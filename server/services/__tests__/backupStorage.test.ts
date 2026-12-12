/**
 * Database backups stay out of the public bucket.
 *
 * Uses an in-memory S3 stub (no network, no database writes):
 *   npx tsx server/services/__tests__/backupStorage.test.ts
 *
 * Checks: backup names can't be guessed; new backups go to the private bucket when one is set
 * up; the list shows where each backup is; download links are short-lived signed links for the
 * right bucket; "Move them now" takes older backups out of the public bucket (or, with no private
 * bucket, renames them to unguessable names) and deletes the public copies.
 */
process.env.DATABASE_URL ||= "postgresql://unused@127.0.0.1:1/unused?sslmode=disable";

let failed = 0;
function expect(cond: any, label: string, detail?: unknown) {
  if (!cond) { failed++; console.error(`✗ ${label}${detail !== undefined ? ` — got: ${JSON.stringify(detail)}` : ""}`); }
  else console.log(`✓ ${label}`);
}

class StubS3 {
  objects = new Map<string, { body: Buffer; at: Date }>();
  async send(cmd: any): Promise<any> {
    const name = cmd.constructor.name as string;
    const { Bucket, Key, Prefix } = cmd.input;
    const id = `${Bucket}/${Key}`;
    switch (name) {
      case "PutObjectCommand":
        this.objects.set(id, { body: Buffer.from(cmd.input.Body), at: new Date() });
        return {};
      case "DeleteObjectCommand":
        this.objects.delete(id);
        return {};
      case "CopyObjectCommand": {
        const o = this.objects.get(decodeURIComponent(cmd.input.CopySource));
        if (!o) { const e: any = new Error("NoSuchKey"); e.name = "NoSuchKey"; throw e; }
        this.objects.set(id, { ...o });
        return {};
      }
      case "HeadObjectCommand":
        if (!this.objects.has(id)) { const e: any = new Error("NotFound"); e.name = "NotFound"; throw e; }
        return {};
      case "ListObjectsV2Command":
        return {
          Contents: [...this.objects.entries()]
            .filter(([k]) => k.startsWith(`${Bucket}/${Prefix}`))
            .map(([k, o]) => ({ Key: k.slice(Bucket.length + 1), Size: o.body.length, LastModified: o.at })),
        };
      default:
        throw new Error(`unexpected command ${name}`);
    }
  }
  has(bucket: string, key: string) { return this.objects.has(`${bucket}/${key}`); }
  keys(bucket: string) { return [...this.objects.keys()].filter(k => k.startsWith(`${bucket}/`)).map(k => k.slice(bucket.length + 1)); }
}

const CFG = { accountId: "acct123", accessKeyId: "AKIDTEST", secretAccessKey: "secretTEST", bucketName: "pub", publicUrl: "https://files.example.com" };
const OLD_KEY = "database-backups/daily/backup_2026-12-01_02-00-00-000.sql.gz";

async function main() {
  const { r2Storage } = await import("../r2StorageService");
  const { databaseBackupService } = await import("../databaseBackupService");
  const svc = databaseBackupService as any;

  // ── 1. Names can't be guessed ─────────────────────────────────────────────
  const when = new Date("2026-12-12T02:00:00.000Z");
  const a = svc.getBackupFilename("daily", when);
  const b = svc.getBackupFilename("daily", when);
  expect(a !== b && /_[0-9a-f]{24}\.sql\.gz$/.test(a), "same moment, different unguessable names", { a, b });

  // ── 2. No private bucket: backups fall back to the public bucket ──────────
  {
    const s3 = new StubS3();
    r2Storage.configureForTesting(s3 as any, { ...CFG });
    expect(r2Storage.getBackupBucketName() === "pub", "without a private bucket, backups use the public bucket");
    await s3.send({ constructor: { name: "PutObjectCommand" }, input: { Bucket: "pub", Key: OLD_KEY, Body: "x" } } as any);
    const list = await databaseBackupService.listBackups();
    expect(list.length === 1 && list[0].location === "public" && !("url" in list[0]), "listed as public, with no permanent link", list);
    const res = await databaseBackupService.secureOldBackups();
    const keys = s3.keys("pub");
    expect(res.target === "public-renamed" && res.moved === 1 && !s3.has("pub", OLD_KEY)
      && keys.length === 1 && /backup_2026-12-01_02-00-00-000_[0-9a-f]{24}\.sql\.gz$/.test(keys[0]),
      "without a private bucket, older backups are renamed to unguessable names", { res, keys });
  }

  // ── 3. Private bucket: new backups go there, older ones are moved ─────────
  {
    const s3 = new StubS3();
    r2Storage.configureForTesting(s3 as any, { ...CFG, privateBucketName: "priv" });
    expect(r2Storage.getBackupBucketName() === "priv", "with a private bucket, backups use it");
    const NEW_KEY = "database-backups/daily/backup_2026-12-12_02-00-00-000_aaaaaaaaaaaaaaaaaaaaaaaa.sql.gz";
    await s3.send({ constructor: { name: "PutObjectCommand" }, input: { Bucket: "pub", Key: OLD_KEY, Body: "old" } } as any);
    await s3.send({ constructor: { name: "PutObjectCommand" }, input: { Bucket: "priv", Key: NEW_KEY, Body: "new" } } as any);

    const list = await databaseBackupService.listBackups();
    const where = Object.fromEntries(list.map(x => [x.key, x.location]));
    expect(where[OLD_KEY] === "public" && where[NEW_KEY] === "private", "list shows each backup's bucket", where);

    const pubLink = await databaseBackupService.getDownloadLink(OLD_KEY);
    const privLink = await databaseBackupService.getDownloadLink(NEW_KEY);
    expect(pubLink?.url.includes("/pub/") && privLink?.url.includes("/priv/")
      && privLink.url.includes("X-Amz-Signature=") && privLink.url.includes("X-Amz-Expires=900"),
      "download links are 15-minute signed links for the right bucket", { pub: pubLink?.url.slice(0, 90), priv: privLink?.url.slice(0, 90) });
    expect(await databaseBackupService.getDownloadLink("database-backups/daily/nope.sql.gz") === null, "no link for an unknown backup");

    const res = await databaseBackupService.secureOldBackups();
    expect(res.target === "private" && res.moved === 1 && res.failed === 0 && s3.has("priv", OLD_KEY) && !s3.has("pub", OLD_KEY),
      "older backup moved to the private bucket and its public copy deleted", res);
    const after = await databaseBackupService.listBackups();
    expect(after.length === 2 && after.every(x => x.location === "private"), "afterwards every backup is private", after.map(x => x.location));
  }

  console.log(failed ? `\n${failed} check(s) failed` : "\nAll backup storage checks passed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });

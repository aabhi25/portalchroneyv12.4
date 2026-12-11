/** The Excel library is large (~430 KB), so it loads only when a sheet is read or downloaded. */
export type XlsxModule = typeof import("xlsx");

export const loadXlsx = (): Promise<XlsxModule> => import("xlsx");

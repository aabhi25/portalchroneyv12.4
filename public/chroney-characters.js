/*
 * Animated chat characters for the Hi Chroney widget: a boy, a girl and an elephant.
 * Loaded by widget.js only when an account picks one in Website chat › Chat avatar.
 * The character blinks, looks around and breathes all the time; unless the account chose
 * "Just blinks" it also plays a short activity every so often (peek-a-boo, wave, wink, music,
 * dozing off, a spin, and on the pill: walking along it, hiding behind it, shrinking to a circle
 * and growing back), with soft sounds unless "No sounds" was chosen. Visitors who ask their device
 * for less motion get a still character. Still pictures of the same characters live in
 * client/public/avatars/avatar-animated-*.png for places that show an image.
 */
(function () {
  'use strict';
  if (window.HiChroneyCharacters) return;
  var SHAPES = {"avatar": {"boy": "<svg viewBox=\"0 0 52 52\" width=\"100%\" height=\"100%\" focusable=\"false\"><defs><radialGradient id=\"hcxbg\" cx=\"50%\" cy=\"40%\" r=\"60%\"><stop offset=\"0%\" stop-color=\"#FFF3B8\"></stop><stop offset=\"100%\" stop-color=\"#F2C14E\"></stop></radialGradient></defs><circle cx=\"26\" cy=\"26\" r=\"26\" fill=\"url(#hcxbg)\"></circle><g class=\"hcx-char\"><path d=\"M7 52 C9 41 17 36.5 26 36.5 C35 36.5 43 41 45 52 Z\" fill=\"#5B7FA6\"></path><path d=\"M20 37.5 Q26 42 32 37.5\" stroke=\"#46698F\" stroke-width=\"1.6\" fill=\"none\" stroke-linecap=\"round\"></path><rect x=\"22\" y=\"30\" width=\"8\" height=\"7.5\" rx=\"3\" fill=\"#E5AE86\"></rect><g class=\"hcx-head\"><ellipse cx=\"15.6\" cy=\"24\" rx=\"1.8\" ry=\"2.6\" fill=\"#EDB993\"></ellipse><ellipse cx=\"36.4\" cy=\"24\" rx=\"1.8\" ry=\"2.6\" fill=\"#EDB993\"></ellipse><ellipse cx=\"26\" cy=\"23\" rx=\"10.6\" ry=\"12\" fill=\"#F4C7A1\"></ellipse><path d=\"M15.2 21 C14.4 11.5 20.8 8.2 27 8.6 C33.8 9 38.4 13.2 37 21.5 C35.2 16.4 31.4 14.6 26.4 15 C21.6 15.4 18.2 17 15.2 21 Z\" fill=\"#3B2A20\"></path><path d=\"M12.6 23 C12.2 9.6 39.8 9.6 39.4 23\" stroke=\"#2B2B2B\" stroke-width=\"2.4\" fill=\"none\" stroke-linecap=\"round\"></path><rect x=\"10\" y=\"19.5\" width=\"5.4\" height=\"9\" rx=\"2.6\" fill=\"#E2553D\"></rect><rect x=\"36.6\" y=\"19.5\" width=\"5.4\" height=\"9\" rx=\"2.6\" fill=\"#E2553D\"></rect><g class=\"hcx-brows\"><path d=\"M19.8 18.6 Q22 17.5 24.2 18.3\" stroke=\"#3B2A20\" stroke-width=\"1.15\" fill=\"none\" stroke-linecap=\"round\"></path><path d=\"M27.8 18.3 Q30 17.5 32.2 18.6\" stroke=\"#3B2A20\" stroke-width=\"1.15\" fill=\"none\" stroke-linecap=\"round\"></path></g><g class=\"hcx-look\"><g class=\"hcx-eye\"><ellipse cx=\"22\" cy=\"22.3\" rx=\"1.6\" ry=\"2.05\" fill=\"#2A1E18\"></ellipse><circle cx=\"22.55\" cy=\"21.6\" r=\".55\" fill=\"#fff\"></circle></g><g class=\"hcx-eye hcx-r\"><ellipse cx=\"30\" cy=\"22.3\" rx=\"1.6\" ry=\"2.05\" fill=\"#2A1E18\"></ellipse><circle cx=\"30.55\" cy=\"21.6\" r=\".55\" fill=\"#fff\"></circle></g></g><g class=\"hcx-cheeks\"><circle cx=\"19.2\" cy=\"26.4\" r=\"1.8\" fill=\"#F08F7E\"></circle><circle cx=\"32.8\" cy=\"26.4\" r=\"1.8\" fill=\"#F08F7E\"></circle></g><path d=\"M26 24.2 Q25.1 25.9 26.4 26.1\" stroke=\"#D3936B\" stroke-width=\".9\" fill=\"none\" stroke-linecap=\"round\"></path><path class=\"hcx-smile\" d=\"M22.8 27.6 Q26 32.4 29.2 27.6 Z\" fill=\"#8A3B2A\"></path><path class=\"hcx-rest\" d=\"M23.3 28 Q26 29.9 28.7 28\" stroke=\"#8A3B2A\" stroke-width=\"1.2\" fill=\"none\" stroke-linecap=\"round\"></path></g><g class=\"hcx-arm\"><path d=\"M37.5 56 L40 36.5\" stroke=\"#5B7FA6\" stroke-width=\"5.5\" stroke-linecap=\"round\"></path><circle cx=\"40.6\" cy=\"32.6\" r=\"4.2\" fill=\"#F4C7A1\"></circle><path d=\"M38.4 29.4 L38 27.4 M40.6 28.6 L40.6 26.4 M42.8 29.4 L43.3 27.4\" stroke=\"#E5AE86\" stroke-width=\"1.3\" stroke-linecap=\"round\"></path></g></g></svg>", "girl": "<svg viewBox=\"0 0 52 52\" width=\"100%\" height=\"100%\" focusable=\"false\"><defs><radialGradient id=\"hcxbg\" cx=\"50%\" cy=\"40%\" r=\"60%\"><stop offset=\"0%\" stop-color=\"#F3ECFF\"></stop><stop offset=\"100%\" stop-color=\"#B99AF0\"></stop></radialGradient></defs><circle cx=\"26\" cy=\"26\" r=\"26\" fill=\"url(#hcxbg)\"></circle><g class=\"hcx-char\"><path d=\"M8 52 C10 42 17 37.5 26 37.5 C35 37.5 42 42 44 52 Z\" fill=\"#7C5CC4\"></path><path d=\"M21.6 38 L26 44.4 L30.4 38 Z\" fill=\"#F3EEFF\"></path><rect x=\"22.2\" y=\"30\" width=\"7.6\" height=\"8\" rx=\"3\" fill=\"#EBB894\"></rect><g class=\"hcx-head\"><path d=\"M14.2 24 C13 12.5 19 7.6 26 7.6 C33 7.6 39 12.5 37.8 24 C37.6 31 38.6 35 37 39 L15 39 C13.4 35 14.4 31 14.2 24 Z\" fill=\"#4A2C22\"></path><ellipse cx=\"26\" cy=\"23.2\" rx=\"10\" ry=\"11.4\" fill=\"#F6CBA8\"></ellipse><path d=\"M15.8 21 C15.6 12.6 21 9.4 26.6 9.6 C32.4 9.8 36.6 13.4 36.2 21 C34.6 16.8 31.6 14.8 27.6 15.4 C24 16 20 18.2 15.8 21 Z\" fill=\"#4A2C22\"></path><path d=\"M14.6 22.5 C14.2 9.8 37.8 9.8 37.4 22.5\" stroke=\"#2B2B2B\" stroke-width=\"1.8\" fill=\"none\" stroke-linecap=\"round\"></path><rect x=\"12.6\" y=\"19.6\" width=\"4.4\" height=\"7.4\" rx=\"2.2\" fill=\"#3A3A3A\"></rect><rect x=\"35\" y=\"19.6\" width=\"4.4\" height=\"7.4\" rx=\"2.2\" fill=\"#3A3A3A\"></rect><path d=\"M14.8 26.6 Q15.2 30.6 19.6 30.8\" stroke=\"#3A3A3A\" stroke-width=\"1.1\" fill=\"none\" stroke-linecap=\"round\"></path><circle cx=\"19.9\" cy=\"30.8\" r=\"1.1\" fill=\"#3A3A3A\"></circle><g class=\"hcx-brows\"><path d=\"M20 18.4 Q22 17.4 24 18.1\" stroke=\"#4A2C22\" stroke-width=\".95\" fill=\"none\" stroke-linecap=\"round\"></path><path d=\"M28 18.1 Q30 17.4 32 18.4\" stroke=\"#4A2C22\" stroke-width=\".95\" fill=\"none\" stroke-linecap=\"round\"></path></g><g class=\"hcx-look\"><g class=\"hcx-eye\"><ellipse cx=\"22\" cy=\"22.4\" rx=\"1.6\" ry=\"2.1\" fill=\"#2A1E18\"></ellipse><circle cx=\"22.55\" cy=\"21.7\" r=\".55\" fill=\"#fff\"></circle><path d=\"M20.5 21.1 L19.4 20.3\" stroke=\"#2A1E18\" stroke-width=\".8\" stroke-linecap=\"round\"></path></g><g class=\"hcx-eye hcx-r\"><ellipse cx=\"30\" cy=\"22.4\" rx=\"1.6\" ry=\"2.1\" fill=\"#2A1E18\"></ellipse><circle cx=\"30.55\" cy=\"21.7\" r=\".55\" fill=\"#fff\"></circle><path d=\"M31.5 21.1 L32.6 20.3\" stroke=\"#2A1E18\" stroke-width=\".8\" stroke-linecap=\"round\"></path></g></g><g class=\"hcx-cheeks\"><circle cx=\"19.4\" cy=\"26.6\" r=\"1.8\" fill=\"#F59AAE\"></circle><circle cx=\"32.6\" cy=\"26.6\" r=\"1.8\" fill=\"#F59AAE\"></circle></g><path d=\"M26 24.4 Q25.2 26 26.4 26.2\" stroke=\"#D99A78\" stroke-width=\".9\" fill=\"none\" stroke-linecap=\"round\"></path><path class=\"hcx-smile\" d=\"M23 27.8 Q26 32.2 29 27.8 Z\" fill=\"#C0475A\"></path><path class=\"hcx-rest\" d=\"M23.4 28.2 Q26 30 28.6 28.2\" stroke=\"#C0475A\" stroke-width=\"1.2\" fill=\"none\" stroke-linecap=\"round\"></path></g><g class=\"hcx-arm\"><path d=\"M37.5 56 L40 36.5\" stroke=\"#7C5CC4\" stroke-width=\"5.5\" stroke-linecap=\"round\"></path><circle cx=\"40.6\" cy=\"32.6\" r=\"4.2\" fill=\"#F6CBA8\"></circle><path d=\"M38.4 29.4 L38 27.4 M40.6 28.6 L40.6 26.4 M42.8 29.4 L43.3 27.4\" stroke=\"#E5AE86\" stroke-width=\"1.3\" stroke-linecap=\"round\"></path></g></g></svg>", "elephant": "<svg viewBox=\"0 0 52 52\" width=\"100%\" height=\"100%\" focusable=\"false\"><defs><radialGradient id=\"hcxbg\" cx=\"50%\" cy=\"40%\" r=\"60%\"><stop offset=\"0%\" stop-color=\"#E6FBF4\"></stop><stop offset=\"100%\" stop-color=\"#86D8C2\"></stop></radialGradient></defs><circle cx=\"26\" cy=\"26\" r=\"26\" fill=\"url(#hcxbg)\"></circle><g class=\"hcx-char\"><path d=\"M9 52 C11 42 18 38 26 38 C34 38 41 42 43 52 Z\" fill=\"#9DB1C9\"></path><path d=\"M18.6 38.4 L33.4 38.4 L26 45.6 Z\" fill=\"#F6B73C\"></path><g class=\"hcx-head\"><g class=\"hcx-ear hcx-l\"><ellipse cx=\"13\" cy=\"23\" rx=\"8.6\" ry=\"10.2\" fill=\"#9DB1C9\"></ellipse><ellipse cx=\"13.8\" cy=\"23.4\" rx=\"5.4\" ry=\"7\" fill=\"#F4B8C4\"></ellipse></g><g class=\"hcx-ear hcx-r\"><ellipse cx=\"39\" cy=\"23\" rx=\"8.6\" ry=\"10.2\" fill=\"#9DB1C9\"></ellipse><ellipse cx=\"38.2\" cy=\"23.4\" rx=\"5.4\" ry=\"7\" fill=\"#F4B8C4\"></ellipse></g><ellipse cx=\"26\" cy=\"22.6\" rx=\"11\" ry=\"10.8\" fill=\"#AFC2D8\"></ellipse><path d=\"M23.6 12.8 Q24.6 9.8 26 12.2 Q27.4 9.6 28.4 12.8\" stroke=\"#7D90AA\" stroke-width=\"1\" fill=\"none\" stroke-linecap=\"round\"></path><g class=\"hcx-brows\"><path d=\"M19.8 17.6 Q21.8 16.6 23.8 17.4\" stroke=\"#6E7F96\" stroke-width=\"1\" fill=\"none\" stroke-linecap=\"round\"></path><path d=\"M28.2 17.4 Q30.2 16.6 32.2 17.6\" stroke=\"#6E7F96\" stroke-width=\"1\" fill=\"none\" stroke-linecap=\"round\"></path></g><g class=\"hcx-look\"><g class=\"hcx-eye\"><ellipse cx=\"22\" cy=\"21.2\" rx=\"1.7\" ry=\"2.15\" fill=\"#2A1E18\"></ellipse><circle cx=\"22.55\" cy=\"20.5\" r=\".6\" fill=\"#fff\"></circle></g><g class=\"hcx-eye hcx-r\"><ellipse cx=\"30\" cy=\"21.2\" rx=\"1.7\" ry=\"2.15\" fill=\"#2A1E18\"></ellipse><circle cx=\"30.55\" cy=\"20.5\" r=\".6\" fill=\"#fff\"></circle></g></g><g class=\"hcx-cheeks\"><circle cx=\"18.6\" cy=\"25.4\" r=\"1.9\" fill=\"#F4A3B5\"></circle><circle cx=\"33.4\" cy=\"25.4\" r=\"1.9\" fill=\"#F4A3B5\"></circle></g><path class=\"hcx-smile\" d=\"M30.6 28.2 Q32.8 31.6 34.4 27.8 Z\" fill=\"#7A3A4A\"></path><path class=\"hcx-rest\" d=\"M30.8 28.6 Q32.6 30 34 28.2\" stroke=\"#6E5060\" stroke-width=\"1.1\" fill=\"none\" stroke-linecap=\"round\"></path><g class=\"hcx-trunk\"><path d=\"M23.2 24.6 C22.8 30.6 23.4 35.6 26.6 38 C28.4 39.2 30.4 38.2 30 36.4 C29.6 35 28.2 35.2 27.8 33.6 C27.4 31.2 28.6 27.6 28.6 24.6 Z\" fill=\"#AFC2D8\"></path><path d=\"M24 29.6 H28 M24.3 32.2 H27.8\" stroke=\"#93A7C0\" stroke-width=\".8\" stroke-linecap=\"round\"></path></g></g></g></svg>"}, "walker": {"boy": "<svg viewBox=\"0 0 30 44\" width=\"100%\" height=\"100%\" style=\"overflow: visible\"><line class=\"hcx-leg hcx-a\" x1=\"12.5\" y1=\"31\" x2=\"12.5\" y2=\"42\" stroke=\"#2F3B4C\" stroke-width=\"3.4\" stroke-linecap=\"round\"></line><line class=\"hcx-leg hcx-b\" x1=\"17.5\" y1=\"31\" x2=\"17.5\" y2=\"42\" stroke=\"#2F3B4C\" stroke-width=\"3.4\" stroke-linecap=\"round\"></line><line class=\"hcx-warm hcx-a\" x1=\"9\" y1=\"22.5\" x2=\"9\" y2=\"31\" stroke=\"#46698F\" stroke-width=\"3\" stroke-linecap=\"round\"></line><line class=\"hcx-warm hcx-b\" x1=\"21\" y1=\"22.5\" x2=\"21\" y2=\"31\" stroke=\"#46698F\" stroke-width=\"3\" stroke-linecap=\"round\"></line><rect x=\"8.5\" y=\"20\" width=\"13\" height=\"13.5\" rx=\"5\" fill=\"#5B7FA6\"></rect><circle cx=\"15\" cy=\"12\" r=\"8\" fill=\"#F4C7A1\"></circle><path d=\"M7.2 11 C6.8 4 11 2.2 15.4 2.4 C20 2.6 23.4 5.6 22.8 11.4 C21.4 8 18.8 7.2 15.4 7.4 C12 7.6 9.6 8.6 7.2 11 Z\" fill=\"#3B2A20\"></path><path d=\"M5.8 12.4 C5.6 1.6 24.4 1.6 24.2 12.4\" stroke=\"#2B2B2B\" stroke-width=\"1.7\" fill=\"none\" stroke-linecap=\"round\"></path><rect x=\"4\" y=\"9.6\" width=\"3.6\" height=\"6\" rx=\"1.8\" fill=\"#E2553D\"></rect><rect x=\"22.4\" y=\"9.6\" width=\"3.6\" height=\"6\" rx=\"1.8\" fill=\"#E2553D\"></rect><circle cx=\"13.2\" cy=\"12.6\" r=\"1.05\" fill=\"#2A1E18\"></circle><circle cx=\"18.6\" cy=\"12.6\" r=\"1.05\" fill=\"#2A1E18\"></circle><path d=\"M13.2 15.4 Q16 17.6 18.8 15.4\" stroke=\"#8A3B2A\" stroke-width=\"1.1\" fill=\"none\" stroke-linecap=\"round\"></path></svg>", "girl": "<svg viewBox=\"0 0 30 44\" width=\"100%\" height=\"100%\" style=\"overflow: visible\"><line class=\"hcx-leg hcx-a\" x1=\"12.5\" y1=\"32\" x2=\"12.5\" y2=\"42\" stroke=\"#3A2E4F\" stroke-width=\"3.2\" stroke-linecap=\"round\"></line><line class=\"hcx-leg hcx-b\" x1=\"17.5\" y1=\"32\" x2=\"17.5\" y2=\"42\" stroke=\"#3A2E4F\" stroke-width=\"3.2\" stroke-linecap=\"round\"></line><line class=\"hcx-warm hcx-a\" x1=\"9.6\" y1=\"22.5\" x2=\"9.6\" y2=\"30.5\" stroke=\"#F6CBA8\" stroke-width=\"2.6\" stroke-linecap=\"round\"></line><line class=\"hcx-warm hcx-b\" x1=\"20.4\" y1=\"22.5\" x2=\"20.4\" y2=\"30.5\" stroke=\"#F6CBA8\" stroke-width=\"2.6\" stroke-linecap=\"round\"></line><path d=\"M7.4 12.6 C6.4 4.6 11 2 15 2 C19 2 23.6 4.6 22.6 12.6 C22.6 16 23.4 18.6 22 20.6 L8 20.6 C6.6 18.6 7.4 16 7.4 12.6 Z\" fill=\"#4A2C22\"></path><path d=\"M10 20.4 L20 20.4 L23 33.6 L7 33.6 Z\" fill=\"#7C5CC4\"></path><circle cx=\"15\" cy=\"12\" r=\"7.4\" fill=\"#F6CBA8\"></circle><path d=\"M7.8 11.2 C7.6 5.2 11.6 3.2 15.4 3.4 C19.4 3.6 22.4 6 22.2 11.2 C20.6 8.2 18 7.2 15.6 7.8 C13 8.4 10.2 9.6 7.8 11.2 Z\" fill=\"#4A2C22\"></path><path d=\"M6.4 12.4 C6.2 1.8 23.8 1.8 23.6 12.4\" stroke=\"#2B2B2B\" stroke-width=\"1.4\" fill=\"none\" stroke-linecap=\"round\"></path><circle cx=\"13.2\" cy=\"12.8\" r=\"1.05\" fill=\"#2A1E18\"></circle><circle cx=\"18.4\" cy=\"12.8\" r=\"1.05\" fill=\"#2A1E18\"></circle><path d=\"M13.2 15.6 Q15.8 17.6 18.4 15.6\" stroke=\"#C0475A\" stroke-width=\"1.1\" fill=\"none\" stroke-linecap=\"round\"></path></svg>", "elephant": "<svg viewBox=\"0 0 30 44\" width=\"100%\" height=\"100%\" style=\"overflow: visible\"><line class=\"hcx-leg hcx-a\" x1=\"7.6\" y1=\"33\" x2=\"7.6\" y2=\"42\" stroke=\"#93A7C0\" stroke-width=\"3.8\" stroke-linecap=\"round\"></line><line class=\"hcx-leg hcx-b\" x1=\"11.8\" y1=\"34\" x2=\"11.8\" y2=\"42\" stroke=\"#93A7C0\" stroke-width=\"3.8\" stroke-linecap=\"round\"></line><line class=\"hcx-leg hcx-a\" x1=\"16.4\" y1=\"34\" x2=\"16.4\" y2=\"42\" stroke=\"#93A7C0\" stroke-width=\"3.8\" stroke-linecap=\"round\"></line><line class=\"hcx-leg hcx-b\" x1=\"20.6\" y1=\"33\" x2=\"20.6\" y2=\"42\" stroke=\"#93A7C0\" stroke-width=\"3.8\" stroke-linecap=\"round\"></line><path d=\"M4.4 29.6 Q1.4 30.6 2.2 34\" stroke=\"#93A7C0\" stroke-width=\"1.4\" fill=\"none\" stroke-linecap=\"round\"></path><ellipse cx=\"13.4\" cy=\"31\" rx=\"10\" ry=\"7\" fill=\"#AFC2D8\"></ellipse><circle cx=\"23\" cy=\"24\" r=\"7\" fill=\"#AFC2D8\"></circle><path d=\"M18.2 27.4 L24.6 30.4 L18.8 32.6 Z\" fill=\"#F6B73C\"></path><g class=\"hcx-ear hcx-l\"><ellipse cx=\"19.4\" cy=\"24.4\" rx=\"4.4\" ry=\"5.6\" fill=\"#9DB1C9\"></ellipse><ellipse cx=\"19.8\" cy=\"24.6\" rx=\"2.6\" ry=\"3.8\" fill=\"#F4B8C4\"></ellipse></g><circle cx=\"25.4\" cy=\"22.2\" r=\"1.05\" fill=\"#2A1E18\"></circle><circle cx=\"26.2\" cy=\"25.8\" r=\"1.2\" fill=\"#F4A3B5\" opacity=\".7\"></circle><path d=\"M28.4 24.4 C31.2 26.4 31.2 30.6 29 33.2\" stroke=\"#AFC2D8\" stroke-width=\"3.2\" fill=\"none\" stroke-linecap=\"round\"></path></svg>"}, "peeker": {"boy": "<svg viewBox=\"0 0 34 34\" width=\"100%\" height=\"100%\"><circle cx=\"17\" cy=\"19\" r=\"11\" fill=\"#F4C7A1\"></circle><path d=\"M6.4 17 C6 7 12 4.4 17.6 4.6 C24 5 28.6 9 27.6 17.4 C25.6 12.6 22 11.4 17.4 11.6 C12.8 12 9.6 13.4 6.4 17 Z\" fill=\"#3B2A20\"></path><path d=\"M4.6 19 C4.4 5.4 29.6 5.4 29.4 19\" stroke=\"#2B2B2B\" stroke-width=\"2.2\" fill=\"none\" stroke-linecap=\"round\"></path><rect x=\"2.4\" y=\"15.6\" width=\"4.8\" height=\"8\" rx=\"2.4\" fill=\"#E2553D\"></rect><rect x=\"26.8\" y=\"15.6\" width=\"4.8\" height=\"8\" rx=\"2.4\" fill=\"#E2553D\"></rect><ellipse cx=\"13.6\" cy=\"18.6\" rx=\"1.7\" ry=\"2.2\" fill=\"#2A1E18\"></ellipse><ellipse cx=\"20.6\" cy=\"18.6\" rx=\"1.7\" ry=\"2.2\" fill=\"#2A1E18\"></ellipse><circle cx=\"14.1\" cy=\"17.8\" r=\".55\" fill=\"#fff\"></circle><circle cx=\"21.1\" cy=\"17.8\" r=\".55\" fill=\"#fff\"></circle></svg>", "girl": "<svg viewBox=\"0 0 34 34\" width=\"100%\" height=\"100%\"><path d=\"M6.6 19 C5.6 8 11 4.4 17 4.4 C23 4.4 28.4 8 27.4 19 L27.4 34 L6.6 34 Z\" fill=\"#4A2C22\"></path><circle cx=\"17\" cy=\"19\" r=\"10.4\" fill=\"#F6CBA8\"></circle><path d=\"M7 17 C6.8 9 12 6 17.4 6.2 C23 6.4 27.2 9.6 27 17 C25.4 13.4 22.4 11.8 18.6 12.4 C15 13 11 14.8 7 17 Z\" fill=\"#4A2C22\"></path><path d=\"M5.6 19 C5.4 6 28.6 6 28.4 19\" stroke=\"#2B2B2B\" stroke-width=\"1.8\" fill=\"none\" stroke-linecap=\"round\"></path><ellipse cx=\"13.6\" cy=\"19\" rx=\"1.7\" ry=\"2.2\" fill=\"#2A1E18\"></ellipse><ellipse cx=\"20.6\" cy=\"19\" rx=\"1.7\" ry=\"2.2\" fill=\"#2A1E18\"></ellipse><circle cx=\"14.1\" cy=\"18.2\" r=\".55\" fill=\"#fff\"></circle><circle cx=\"21.1\" cy=\"18.2\" r=\".55\" fill=\"#fff\"></circle><path d=\"M12 17.6 L10.9 16.8 M22.2 17.6 L23.3 16.8\" stroke=\"#2A1E18\" stroke-width=\".8\" stroke-linecap=\"round\"></path></svg>", "elephant": "<svg viewBox=\"0 0 34 34\" width=\"100%\" height=\"100%\" style=\"overflow: visible\"><g class=\"hcx-ear hcx-l\"><ellipse cx=\"6\" cy=\"18\" rx=\"6.4\" ry=\"8\" fill=\"#9DB1C9\"></ellipse><ellipse cx=\"6.6\" cy=\"18.4\" rx=\"4\" ry=\"5.6\" fill=\"#F4B8C4\"></ellipse></g><g class=\"hcx-ear hcx-r\"><ellipse cx=\"28\" cy=\"18\" rx=\"6.4\" ry=\"8\" fill=\"#9DB1C9\"></ellipse><ellipse cx=\"27.4\" cy=\"18.4\" rx=\"4\" ry=\"5.6\" fill=\"#F4B8C4\"></ellipse></g><circle cx=\"17\" cy=\"19\" r=\"10.6\" fill=\"#AFC2D8\"></circle><ellipse cx=\"13.4\" cy=\"18.4\" rx=\"1.7\" ry=\"2.2\" fill=\"#2A1E18\"></ellipse><ellipse cx=\"20.6\" cy=\"18.4\" rx=\"1.7\" ry=\"2.2\" fill=\"#2A1E18\"></ellipse><circle cx=\"13.9\" cy=\"17.6\" r=\".55\" fill=\"#fff\"></circle><circle cx=\"21.1\" cy=\"17.6\" r=\".55\" fill=\"#fff\"></circle><path d=\"M15 23 C14.8 28 15.2 32 17.6 34\" stroke=\"#AFC2D8\" stroke-width=\"4.4\" fill=\"none\" stroke-linecap=\"round\"></path></svg>"}};
  var KINDS = {
    boy: { pitch: 1 },
    girl: { pitch: 1.3 },
    elephant: { pitch: 0.8 },
  };
  // Activities and how long each runs (ms). 'pill' ones need the full pill (room above it).
  var ACTS = { peek: 3200, wave: 2400, wink: 1600, music: 3600, sleep: 4400, spin: 1600, walk: 6400, hide: 4400, regrow: 2400 };
  var PILL_ONLY = { walk: 1, hide: 1, regrow: 1 };

  var CSS = [
    '.hcx,.hcx-layer{line-height:0}.hcx svg{display:block;overflow:hidden}.hcx-layer svg{display:block;overflow:visible}',
    '.hcx-slot{position:relative}#hichroney-widget-button .hcx-slot .hcx.hcx svg{width:100%!important;height:100%!important;max-width:none!important}',
    '@media (max-width:480px){#hichroney-widget-button.pill-style .hcx-slot.hcx-slot{width:36px!important;height:36px!important}}',
    '.hcx-char,.hcx-head,.hcx-eye,.hcx-arm,.hcx-leg,.hcx-warm,.hcx-ear,.hcx-trunk{transform-box:fill-box}',
    '.hcx-char{transform-origin:50% 100%}.hcx-head{transform-origin:50% 92%;animation:hcx-breathe 3.6s ease-in-out infinite}',
    '.hcx-eye{transform-origin:center;animation:hcx-blink 5.4s infinite}.hcx-look{animation:hcx-glance 9s ease-in-out infinite}',
    '.hcx-cheeks{opacity:0;transition:opacity .3s}.hcx-smile{opacity:0}.hcx-brows{transition:transform .3s}',
    '.hcx-act-wave .hcx-cheeks,.hcx-act-wink .hcx-cheeks,.hcx-act-regrow .hcx-cheeks{opacity:.55}',
    '.hcx-act-wave .hcx-smile,.hcx-act-wink .hcx-smile,.hcx-act-music .hcx-smile,.hcx-act-regrow .hcx-smile{opacity:1}',
    '.hcx-act-wave .hcx-rest,.hcx-act-wink .hcx-rest,.hcx-act-music .hcx-rest,.hcx-act-regrow .hcx-rest{opacity:0}',
    '.hcx-act-regrow .hcx-brows{transform:translateY(-1.3px)}.hcx-act-regrow .hcx-look{animation:none;transform:translateX(1.5px)}',
    '.hcx-arm{transform-origin:20% 100%;transform:translateY(30px)}',
    '.hcx-ear.hcx-l{transform-origin:100% 50%}.hcx-ear.hcx-r{transform-origin:0 50%}.hcx-ear{animation:hcx-flap 4.2s ease-in-out infinite}',
    '.hcx-trunk{transform-origin:50% 0;animation:hcx-trunk 3.8s ease-in-out infinite}',
    '.hcx-act-peek .hcx-char{animation:hcx-peek 3.2s ease-in-out}.hcx-act-hide .hcx-char{animation:hcx-duck 4.4s ease-in-out}',
    '.hcx-act-walk .hcx-char{animation:hcx-gone 6.4s ease-in-out}.hcx-act-spin .hcx-char{transform-origin:50% 60%;animation:hcx-spin 1.6s cubic-bezier(.5,0,.3,1)}',
    '.hcx-act-regrow{animation:hcx-hop .7s cubic-bezier(.34,1.56,.64,1)}',
    '.hcx-act-wave .hcx-arm{animation:hcx-wave 2.4s ease-in-out}.hcx-act-wink .hcx-eye.hcx-r{animation:hcx-wink 1.6s}',
    '.hcx-act-music .hcx-head{animation:hcx-bob .4s ease-in-out infinite alternate}.hcx-act-music .hcx-eye{animation:none;transform:scaleY(.15)}',
    '.hcx-act-sleep .hcx-eye{animation:hcx-sleepeye 4.4s ease-in-out}.hcx-act-sleep .hcx-head{animation:hcx-droop 4.4s ease-in-out}',
    '.hcx-c-elephant.hcx-act-wave .hcx-trunk{animation:hcx-trunkwave 2.4s ease-in-out}.hcx-c-elephant.hcx-act-music .hcx-trunk{animation:hcx-trunkwave 1.2s ease-in-out infinite}',
    '.hcx-layer{position:fixed;pointer-events:none;margin:0;padding:0}',
    '.hcx-walker,.hcx-peeker,.hcx-fx{position:absolute;display:block}.hcx-wflip{display:block;width:100%;height:100%}',
    '.hcx-walker{opacity:0;animation:hcx-walkpath 6.4s ease-in-out}.hcx-wflip{animation:hcx-flip 6.4s steps(1)}',
    '.hcx-leg,.hcx-warm{transform-origin:50% 0}.hcx-act-walk .hcx-leg.hcx-a,.hcx-act-walk .hcx-warm.hcx-b{animation:hcx-swing .32s ease-in-out infinite alternate}',
    '.hcx-act-walk .hcx-leg.hcx-b,.hcx-act-walk .hcx-warm.hcx-a{animation:hcx-swing .32s ease-in-out infinite alternate-reverse}',
    '.hcx-peeker{opacity:0;animation:hcx-peekbox 4.4s ease-in-out}',
    '.hcx-fx span{position:absolute;opacity:0;font:700 12px/1 -apple-system,BlinkMacSystemFont,sans-serif;color:#46698F}',
    '.hcx-act-music .hcx-fx .hcx-note{animation:hcx-floatup 1.3s ease-out infinite}.hcx-act-sleep .hcx-fx .hcx-zz{animation:hcx-zfloat 1.6s ease-out infinite}',
    '#hichroney-widget-button.hcx-morph{transition:width .6s cubic-bezier(.34,1.56,.64,1)!important}',
    '#hichroney-widget-button.hcx-shrunk{width:68px!important}',
    '#hichroney-widget-button.hcx-morph .pill-input-container{transition:opacity .25s,max-width .5s,padding .5s}',
    '#hichroney-widget-button.hcx-shrunk .pill-input-container{opacity:0!important;max-width:0!important;padding:0!important;flex:0 0 0!important;overflow:hidden!important}',
    '@keyframes hcx-blink{0%,44%,48%,90%,94%,98%,100%{transform:scaleY(1)}46%,92%,96%{transform:scaleY(.1)}}',
    '@keyframes hcx-glance{0%,25%,75%,100%{transform:none}32%,45%{transform:translateX(1.4px)}55%,68%{transform:translateX(-1.4px)}}',
    '@keyframes hcx-breathe{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2deg) translateY(-.6px)}}',
    '@keyframes hcx-hop{30%{transform:translateY(-6px) scale(1.06)}60%{transform:translateY(1px) scale(.98)}}',
    '@keyframes hcx-peek{14%,44%{transform:translateY(44px)}54%,74%{transform:translate(17px,15px) rotate(-30deg)}84%{transform:translateY(44px)}93%{transform:translateY(-4px)}}',
    '@keyframes hcx-duck{10%,88%{transform:translateY(46px)}95%{transform:translateY(-4px)}}@keyframes hcx-gone{6%,92%{transform:translateY(46px)}}',
    '@keyframes hcx-peekbox{0%,12%{opacity:1;transform:translate(0,var(--hcx-hid))}22%,36%{transform:translate(0,var(--hcx-pk))}44%,52%{transform:translate(0,var(--hcx-hid))}53%{transform:translate(var(--hcx-dx2),var(--hcx-hid))}63%,78%{transform:translate(var(--hcx-dx2),var(--hcx-pk)) rotate(-14deg)}86%,100%{opacity:1;transform:translate(var(--hcx-dx2),var(--hcx-hid))}}',
    '@keyframes hcx-walkpath{0%{opacity:0;transform:translate(0,var(--hcx-up)) scale(.5)}7%{opacity:1;transform:translate(0,-14px) scale(1)}11%{opacity:1;transform:none}44%,56%{opacity:1;transform:translate(var(--hcx-dx),0)}89%{opacity:1;transform:none}94%{opacity:1;transform:translate(0,-14px)}100%{opacity:0;transform:translate(0,var(--hcx-up)) scale(.5)}}',
    '@keyframes hcx-flip{0%{transform:none}50%{transform:scaleX(-1)}}@keyframes hcx-swing{from{transform:rotate(28deg)}to{transform:rotate(-28deg)}}',
    '@keyframes hcx-wave{0%,100%{transform:translateY(30px)}15%,80%{transform:none}25%,45%{transform:rotate(-20deg)}35%,55%{transform:rotate(16deg)}65%{transform:rotate(-10deg)}}',
    '@keyframes hcx-wink{20%,70%{transform:scaleY(.1)}}@keyframes hcx-bob{from{transform:rotate(-8deg)}to{transform:rotate(8deg) translateY(-.8px)}}',
    '@keyframes hcx-spin{70%{transform:rotate(380deg)}85%{transform:rotate(350deg)}100%{transform:rotate(360deg)}}',
    '@keyframes hcx-sleepeye{12%,80%{transform:scaleY(.12)}86%,94%{transform:scaleY(1.35)}}@keyframes hcx-droop{15%,78%{transform:rotate(12deg) translateY(1.5px)}86%{transform:translateY(-3px)}}',
    '@keyframes hcx-floatup{0%{opacity:0;transform:translate(0,0) scale(.6)}20%{opacity:1}100%{opacity:0;transform:translate(var(--hcx-ndx),-44px) rotate(18deg)}}',
    '@keyframes hcx-zfloat{0%{opacity:0;transform:translate(0,0) scale(.6)}25%{opacity:1}100%{opacity:0;transform:translate(16px,-40px) scale(1.2)}}',
    '@keyframes hcx-flap{0%,70%,86%,100%{transform:none}74%,82%{transform:scaleX(.7)}78%{transform:none}}',
    '@keyframes hcx-trunk{0%,100%{transform:rotate(-4deg)}50%{transform:rotate(5deg)}}',
    '@keyframes hcx-trunkwave{0%,100%{transform:none}20%,40%,60%{transform:rotate(-58deg)}30%,50%,70%{transform:rotate(-36deg)}}',
    '@media (prefers-reduced-motion:reduce){.hcx *,.hcx-layer *{animation:none!important;transition:none!important}}',
  ].join('\n');

  var NOTE = '<svg width="12" height="14" viewBox="0 0 10 15"><path d="M5.6 11.5V1c2 1 3.6 2 3.8 4.2" stroke="currentColor" stroke-width="1.6" fill="none"></path><ellipse cx="3.6" cy="11.8" rx="2.8" ry="2.1" fill="currentColor"></ellipse></svg>';

  var uid = 0;
  var players = [];
  function injectCss() {
    if (document.getElementById('hcx-style')) return;
    var style = document.createElement('style');
    style.id = 'hcx-style';
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }
  function kindOf(kind) { return SHAPES.avatar[kind] ? kind : 'boy'; }
  function withIds(svg) { uid += 1; return svg.replace(/hcxbg/g, 'hcxbg' + uid); }
  /** The character's circle picture as HTML (animated once the style is on the page). */
  function avatarHtml(kind) {
    kind = kindOf(kind);
    return '<span class="hcx hcx-c-' + kind + '" style="display:block;width:100%;height:100%;border-radius:50%;overflow:hidden">' + withIds(SHAPES.avatar[kind]) + '</span>';
  }

  // ---------- sound (only after the visitor's first tap/click/key: browsers block it before) ----------
  var audio = null;
  function unlockAudio() {
    try {
      if (!audio) { var Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) audio = new Ctx(); }
      if (audio && audio.state === 'suspended') audio.resume().catch(function () {});
    } catch (e) {}
  }
  ['pointerdown', 'touchstart', 'keydown'].forEach(function (ev) { window.addEventListener(ev, unlockAudio, { passive: true, capture: true }); });
  function tone(freq, start, len, type, peak, endFreq) {
    var t = audio.currentTime + start;
    var o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + len * 0.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + len + 0.02);
  }
  function toot(at) { tone(250, at, 0.42, 'sawtooth', 0.05, 520); tone(375, at, 0.42, 'square', 0.02, 780); }
  function playSound(kind, act) {
    try {
      if (!audio || audio.state !== 'running') return;
      var p = KINDS[kind].pitch;
      var T = function (f, a, b, c, d, e) { tone(f * p, a, b, c, d, e ? e * p : e); };
      if (kind === 'elephant') {
        if (act === 'peek') return toot(1.7);
        if (act === 'hide') { toot(0.95); return toot(2.75); }
        if (act === 'wave') { toot(0.3); return toot(0.85); }
        if (act === 'music') { [0.1, 0.7, 1.3, 1.6, 2.2].forEach(toot); return; }
      }
      if (act === 'regrow') T(380, 1.0, 0.16, 'sine', 0.22, 900);
      else if (act === 'peek') { T(420, 0.35, 0.18, 'sine', 0.12, 220); T(600, 1.7, 0.14, 'sine', 0.15, 1150); }
      else if (act === 'hide') { T(700, 0.95, 0.12, 'sine', 0.13, 1250); T(760, 2.75, 0.12, 'sine', 0.13, 1350); }
      else if (act === 'walk') { for (var i = 0; i < 16; i++) { if (i !== 7 && i !== 8) T(i % 2 ? 210 : 170, 0.75 + i * 0.32, 0.05, 'triangle', 0.1); } }
      else if (act === 'wave') { T(660, 0.25, 0.13, 'sine', 0.13); T(880, 0.4, 0.18, 'sine', 0.13); }
      else if (act === 'wink') { T(1500, 0.3, 0.2, 'triangle', 0.08); T(2000, 0.38, 0.2, 'triangle', 0.06); }
      else if (act === 'music') { [523, 659, 784, 659, 880, 784].forEach(function (f, i) { T(f, 0.1 + i * 0.4, 0.3, 'triangle', 0.1); }); }
      else if (act === 'sleep') { T(230, 0.5, 1.0, 'sine', 0.06, 160); T(230, 1.8, 1.0, 'sine', 0.06, 160); T(480, 3.75, 0.14, 'square', 0.05, 1100); }
      else if (act === 'spin') T(300, 0, 1.0, 'sine', 0.1, 1400);
    } catch (e) {}
  }

  // ---------- the chat button ----------
  /**
   * Draws the character in every ".hcx-slot" inside the chat button (also ones added later, as the
   * button is redrawn when the chat opens and closes) and, unless motion is 'calm', plays short
   * activities every so often. motion: 'lively' (with sounds) | 'quiet' (no sounds) | 'calm'.
   */
  function mount(button, kind, motion) {
    if (!button || button.__hcx) return;
    button.__hcx = true;
    kind = kindOf(kind);
    injectCss();
    var upgrade = function () {
      var slots = button.querySelectorAll('.hcx-slot:not([data-hcx])');
      for (var i = 0; i < slots.length; i++) {
        slots[i].setAttribute('data-hcx', '1');
        slots[i].style.backgroundImage = 'none';
        slots[i].innerHTML = avatarHtml(kind) + '<span class="hcx-fx" aria-hidden="true"></span>';
      }
    };
    upgrade();
    if (window.MutationObserver) new MutationObserver(upgrade).observe(button, { childList: true, subtree: true });

    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || motion === 'calm') return;
    var sounds = motion !== 'quiet';

    var roots = function () {
      var all = button.querySelectorAll('.hcx'), out = [];
      for (var i = 0; i < all.length; i++) if (all[i].offsetWidth > 0) out.push(all[i]);
      return out;
    };
    var nudgeShowing = function () {
      return ['hichroney-proactive-nudge', 'hichroney-message-nudges'].some(function (id) {
        var el = document.getElementById(id);
        if (!el) return false;
        var cs = getComputedStyle(el), r = el.getBoundingClientRect();
        return cs.display !== 'none' && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.05 && r.height > 0;
      });
    };
    var pillIdle = function () {
      var c = button.classList;
      return c.contains('pill-style') && !c.contains('pill--close') && !c.contains('pill-expanded') &&
        (c.contains('hcx-morph') || button.getBoundingClientRect().width > 150) && !nudgeShowing();
    };
    var fixedParent = function () {
      for (var n = button; n && n !== document.body; n = n.parentElement) {
        if (getComputedStyle(n).position === 'fixed') return n;
      }
      return button;
    };

    var layer = null;
    var clearLayer = function () { if (layer && layer.parentNode) layer.parentNode.removeChild(layer); layer = null; };
    var showLayer = function (act, root) {
      clearLayer();
      var rect = button.getBoundingClientRect(), ar = root.getBoundingClientRect();
      var s = ar.width / 52;
      var z = parseInt(getComputedStyle(fixedParent()).zIndex, 10);
      layer = document.createElement('div');
      layer.className = 'hcx-layer hcx-c-' + kind + ' hcx-act-' + act;
      layer.setAttribute('aria-hidden', 'true');
      layer.style.cssText = 'left:' + rect.left + 'px;top:' + rect.top + 'px;width:' + rect.width + 'px;height:' + rect.height + 'px;z-index:' + (isNaN(z) ? 999998 : z - 1);
      if (act === 'walk') {
        var w = 38 * s, h = 56 * s;
        var left = ar.left - rect.left + ar.width / 2 - w / 2;
        var dx = rect.width - left - w - 16;
        layer.innerHTML = '<span class="hcx-walker" style="left:' + left + 'px;bottom:' + (rect.height - 2) + 'px;width:' + w + 'px;height:' + h + 'px;--hcx-dx:' + dx + 'px;--hcx-up:' + (rect.height / 2 + h / 2) + 'px"><span class="hcx-wflip">' + SHAPES.walker[kind] + '</span></span>';
      } else {
        var size = 40 * s;
        layer.innerHTML = '<span class="hcx-peeker" style="right:' + Math.round(rect.width * 0.2) + 'px;top:0;width:' + size + 'px;height:' + size + 'px;--hcx-hid:' + (size * 0.7) + 'px;--hcx-pk:' + (-size * 0.6) + 'px;--hcx-dx2:' + (-rect.width * 0.42) + 'px">' + SHAPES.peeker[kind] + '</span>';
      }
      document.body.appendChild(layer);
    };
    var fx = function (act, root) {
      var box = root.parentNode && root.parentNode.querySelector('.hcx-fx');
      if (!box) return;
      box.style.cssText = 'left:0;top:0;width:100%;height:0;overflow:visible;pointer-events:none';
      if (act === 'music') {
        box.innerHTML = [['60%', '14px', '0s', '#3B2A20'], ['15%', '-12px', '.45s', '#B85A2E'], ['42%', '4px', '.9s', '#46698F']].map(function (n) {
          return '<span class="hcx-note" style="left:' + n[0] + ';top:-6px;color:' + n[3] + ';--hcx-ndx:' + n[1] + ';animation-delay:' + n[2] + '">' + NOTE + '</span>';
        }).join('');
      } else if (act === 'sleep') {
        box.innerHTML = [['12px', '0s'], ['15px', '.55s'], ['18px', '1.1s']].map(function (z, i) {
          return '<span class="hcx-zz" style="left:62%;top:0;font-size:' + z[0] + ';animation-delay:' + z[1] + '">' + (i === 2 ? 'Z' : 'z') + '</span>';
        }).join('');
      } else box.innerHTML = '';
    };

    var busy = false;
    var run = function (act) {
      var list = roots();
      if (!list.length) return;
      busy = true;
      var all = Object.keys(ACTS).map(function (a) { return 'hcx-act-' + a; });
      list.forEach(function (r) { all.forEach(function (c) { r.classList.remove(c); }); void r.offsetWidth; r.classList.add('hcx-act-' + act); fx(act, r); });
      if (act === 'walk' || act === 'hide') showLayer(act, list[0]);
      if (act === 'regrow') {
        list.forEach(function (r) { r.classList.remove('hcx-act-regrow'); });
        button.classList.add('hcx-morph', 'hcx-shrunk');
        setTimeout(function () {
          button.classList.remove('hcx-shrunk');
          list.forEach(function (r) { void r.offsetWidth; r.classList.add('hcx-act-regrow'); });
        }, 1000);
      }
      if (sounds) playSound(kind, act);
      var watch = null, endTimer = null;
      var end = function () {
        clearTimeout(endTimer); clearInterval(watch);
        list.forEach(function (r) { r.classList.remove('hcx-act-' + act); fx('', r); });
        button.classList.remove('hcx-morph', 'hcx-shrunk');
        clearLayer();
        busy = false;
      };
      endTimer = setTimeout(end, ACTS[act] + (act === 'regrow' ? 1000 : 0));
      // Walking or hiding above the pill stops at once if a nudge bubble appears there, or the chat opens.
      if (PILL_ONLY[act]) watch = setInterval(function () { if (!pillIdle()) end(); }, 250);
    };

    // Every 9–15 s at first, slowing down as the visit goes on (never more than every 40 s).
    var count = 0, last = '';
    var next = function () {
      var gap = (9000 + Math.random() * 6000) * Math.pow(1.35, Math.floor(count / 6));
      setTimeout(tick, Math.min(gap, 40000));
    };
    var tick = function () {
      if (document.hidden || busy || !roots().length) return next();
      var pill = pillIdle();
      var pick;
      if (pill && count % 5 === 4) pick = 'regrow';
      else {
        var choices = Object.keys(ACTS).filter(function (a) { return a !== last && a !== 'regrow' && (pill || !PILL_ONLY[a]); });
        pick = choices[Math.floor(Math.random() * choices.length)];
      }
      last = pick;
      count += 1;
      run(pick);
      next();
    };
    setTimeout(tick, 3500 + Math.random() * 2000);
    players.push(function (act) { if (ACTS[act] && !busy && (pillIdle() || !PILL_ONLY[act])) run(act); });
  }
  /** Plays one activity now on every mounted chat button (e.g. play('walk')); ignored while one runs. */
  function play(act) { players.forEach(function (p) { p(act); }); }

  window.HiChroneyCharacters = { mount: mount, play: play, avatarHtml: avatarHtml, injectCss: injectCss, kinds: Object.keys(KINDS) };
})();

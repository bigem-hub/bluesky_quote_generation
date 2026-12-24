/* ==========================================================================
   LemoQuote - shared icon + illustration system
   Loaded before lemo.js and the dashboard script.
   Uses a curated set of Lucide SVG geometries (lucide-static v1.96.0, ISC)
   plus custom LemoQuote feature marks / illustrations on the same 24px grid.
   Exposes window.LemoIcon(name, opts), window.LemoIllustration(name, opts),
   window.LemoIcons, and hydrates [data-lq-icon] placeholders.
   ========================================================================== */
(function () {
  "use strict";

  var LUCIDE = {
  "house": "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\" /> <path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\" />",
  "plus": "<path d=\"M5 12h14\" /> <path d=\"M12 5v14\" />",
  "x": "<path d=\"M18 6 6 18\" /> <path d=\"m6 6 12 12\" />",
  "settings": "<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\" /> <circle cx=\"12\" cy=\"12\" r=\"3\" />",
  "sparkles": "<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\" /> <path d=\"M20 2v4\" /> <path d=\"M22 4h-4\" /> <circle cx=\"4\" cy=\"20\" r=\"2\" />",
  "check": "<path d=\"M20 6 9 17l-5-5\" />",
  "star": "<path d=\"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z\" />",
  "flame": "<path d=\"M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4\" />",
  "moon-star": "<path d=\"M18 5h4\" /> <path d=\"M20 3v4\" /> <path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\" />",
  "sun": "<circle cx=\"12\" cy=\"12\" r=\"4\" /> <path d=\"M12 2v2\" /> <path d=\"M12 20v2\" /> <path d=\"m4.93 4.93 1.41 1.41\" /> <path d=\"m17.66 17.66 1.41 1.41\" /> <path d=\"M2 12h2\" /> <path d=\"M20 12h2\" /> <path d=\"m6.34 17.66-1.41 1.41\" /> <path d=\"m19.07 4.93-1.41 1.41\" />",
  "moon": "<path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\" />",
  "sunset": "<path d=\"M12 9V3\" /> <path d=\"m15 6-3 3-3-3\" /> <path d=\"M16 17a4 4 0 0 0-8 0\" /> <path d=\"m19.07 9.93-1.41 1.41\" /> <path d=\"M2 17h2\" /> <path d=\"M20 17h2\" /> <path d=\"M22 21H2\" /> <path d=\"m4.93 9.93 1.41 1.41\" />",
  "cloud-sun": "<path d=\"M12 2v2\" /> <path d=\"m4.93 4.93 1.41 1.41\" /> <path d=\"M20 12h2\" /> <path d=\"m19.07 4.93-1.41 1.41\" /> <path d=\"M15.947 12.65a4 4 0 0 0-5.925-4.128\" /> <path d=\"M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6\" />",
  "cloud": "<path d=\"M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9\" />",
  "cloud-rain": "<path d=\"M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242\" /> <path d=\"M16 14v6\" /> <path d=\"M8 14v6\" /> <path d=\"M12 16v6\" />",
  "cloud-fog": "<path d=\"M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242\" /> <path d=\"M16 17H7\" /> <path d=\"M17 21H9\" />",
  "eye": "<path d=\"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0\" /> <circle cx=\"12\" cy=\"12\" r=\"3\" />",
  "coffee": "<path d=\"M10 2v2\" /> <path d=\"M14 2v2\" /> <path d=\"M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1\" /> <path d=\"M6 2v2\" />",
  "target": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <circle cx=\"12\" cy=\"12\" r=\"6\" /> <circle cx=\"12\" cy=\"12\" r=\"2\" />",
  "trophy": "<path d=\"M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2\" /> <path d=\"M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2\" /> <path d=\"M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3\" /> <path d=\"M4 22h16\" /> <path d=\"M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z\" /> <path d=\"M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3\" />",
  "swords": "<path d=\"m13 19 6-6\" /> <path d=\"M14.5 17.5 3.586 6.586A2 2 0 0 1 3 5.172V3h2.172a2 2 0 0 1 1.414.586L17.5 14.5\" /> <path d=\"m14.828 6.172 2.586-2.586A2 2 0 0 1 18.828 3H21v2.172a2 2 0 0 1-.586 1.414l-2.586 2.586\" /> <path d=\"m16 16 4 4\" /> <path d=\"m19 21 2-2\" /> <path d=\"m5 14 4 4\" /> <path d=\"m5 21-2-2\" /> <path d=\"M7.5 16.5 4 20\" />",
  "palette": "<path d=\"M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z\" /> <circle cx=\"13.5\" cy=\"6.5\" r=\".5\" fill=\"currentColor\" /> <circle cx=\"17.5\" cy=\"10.5\" r=\".5\" fill=\"currentColor\" /> <circle cx=\"6.5\" cy=\"12.5\" r=\".5\" fill=\"currentColor\" /> <circle cx=\"8.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\" />",
  "camera": "<path d=\"M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z\" /> <circle cx=\"12\" cy=\"13\" r=\"3\" />",
  "brain": "<path d=\"M12 18V5\" /> <path d=\"M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4\" /> <path d=\"M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294\" /> <path d=\"M17.996 5.125a4 4 0 0 1 2.526 5.77\" /> <path d=\"M18 18a4 4 0 0 0 2-7.465\" /> <path d=\"M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517\" /> <path d=\"M6 18a4 4 0 0 1-2-7.465\" /> <path d=\"M6.004 5.125a4 4 0 0 0-2.526 5.77\" />",
  "feather": "<path d=\"M14.086 18.412A2 2 0 0 1 12.67 19H5v-7.672a2 2 0 0 1 .586-1.414L11.75 3.75a6 6 0 1 1 8.49 8.49z\" /> <path d=\"M16 8 2 22\" /> <path d=\"M17.488 15H9\" />",
  "rose": "<path d=\"M17 10h-1a4 4 0 1 1 4-4v.534\" /> <path d=\"M17 6h1a4 4 0 0 1 1.42 7.74l-2.29.87a6 6 0 0 1-5.339-10.68l2.069-1.31\" /> <path d=\"M4.5 17c2.8-.5 4.4 0 5.5.8s1.8 2.2 2.3 3.7c-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2\" /> <path d=\"M9.77 12C4 15 2 22 2 22\" /> <circle cx=\"17\" cy=\"8\" r=\"2\" />",
  "landmark": "<path d=\"M10 18v-7\" /> <path d=\"M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z\" /> <path d=\"M14 18v-7\" /> <path d=\"M18 18v-7\" /> <path d=\"M3 22h18\" /> <path d=\"M6 18v-7\" />",
  "tornado": "<path d=\"M21 4H3\" /> <path d=\"M18 8H6\" /> <path d=\"M19 12H9\" /> <path d=\"M16 16h-6\" /> <path d=\"M11 20H9\" />",
  "heart-crack": "<path d=\"M12.409 5.824c-.702.792-1.15 1.496-1.415 2.166l2.153 2.156a.5.5 0 0 1 0 .707l-2.293 2.293a.5.5 0 0 0 0 .707L12 15\" /> <path d=\"M13.508 20.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5a5.5 5.5 0 0 1 9.591-3.677.6.6 0 0 0 .818.001A5.5 5.5 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5z\" />",
  "zap": "<path d=\"M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z\" />",
  "hourglass": "<path d=\"M5 22h14\" /> <path d=\"M5 2h14\" /> <path d=\"M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22\" /> <path d=\"M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2\" />",
  "circle-dashed": "<path d=\"M10.1 2.182a10 10 0 0 1 3.8 0\" /> <path d=\"M13.9 21.818a10 10 0 0 1-3.8 0\" /> <path d=\"M17.609 3.721a10 10 0 0 1 2.69 2.7\" /> <path d=\"M2.182 13.9a10 10 0 0 1 0-3.8\" /> <path d=\"M20.279 17.609a10 10 0 0 1-2.7 2.69\" /> <path d=\"M21.818 10.1a10 10 0 0 1 0 3.8\" /> <path d=\"M3.721 6.391a10 10 0 0 1 2.7-2.69\" /> <path d=\"M6.391 20.279a10 10 0 0 1-2.69-2.7\" />",
  "bird": "<path d=\"M16 7h.01\" /> <path d=\"M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20\" /> <path d=\"m20 7 2 .5-2 .5\" /> <path d=\"M10 18v3\" /> <path d=\"M14 17.75V21\" /> <path d=\"M7 18a6 6 0 0 0 3.84-10.61\" />",
  "mountain-snow": "<path d=\"m4.557 12.585 3.161 3.1a1 1 0 0 0 1.475-.082l1.835-2.248a1 1 0 0 1 1.49-.068l1.407 1.438a1 1 0 0 0 1.347.076l3.821-3.114\" /> <path d=\"M9.895 2.553a1 1 0 0 0-1.777-.021l-.06.135-6 17A1 1 0 0 0 3.001 21h18a1 1 0 0 0 .941-1.336l-5-14a1 1 0 0 0-1.717-.296l-1.208 1.993a1 1 0 0 1-1.752-.067z\" />",
  "sprout": "<path d=\"M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3\" /> <path d=\"M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4\" /> <path d=\"M5 21h14\" />",
  "iteration-ccw": "<path d=\"m16 14 4 4-4 4\" /> <path d=\"M20 10a8 8 0 1 0-8 8h8\" />",
  "dices": "<rect width=\"12\" height=\"12\" x=\"2\" y=\"10\" rx=\"2\" ry=\"2\" /> <path d=\"m17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6\" /> <path d=\"M6 18h.01\" /> <path d=\"M10 14h.01\" /> <path d=\"M15 6h.01\" /> <path d=\"M18 9h.01\" />",
  "dna": "<path d=\"m10 16 1.5 1.5\" /> <path d=\"m14 8-1.5-1.5\" /> <path d=\"M15 2c-1.798 1.998-2.518 3.995-2.807 5.993\" /> <path d=\"m16.5 10.5 1 1\" /> <path d=\"m17 6-2.891-2.891\" /> <path d=\"M2 15c6.667-6 13.333 0 20-6\" /> <path d=\"m20 9 .891.891\" /> <path d=\"M3.109 14.109 4 15\" /> <path d=\"m6.5 12.5 1 1\" /> <path d=\"m7 18 2.891 2.891\" /> <path d=\"M9 22c1.798-1.998 2.518-3.995 2.807-5.993\" />",
  "square-pen": "<path d=\"M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7\" /> <path d=\"M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z\" />",
  "sliders-horizontal": "<path d=\"M10 5H3\" /> <path d=\"M12 19H3\" /> <path d=\"M14 3v4\" /> <path d=\"M16 17v4\" /> <path d=\"M21 12h-9\" /> <path d=\"M21 19h-5\" /> <path d=\"M21 5h-7\" /> <path d=\"M8 10v4\" /> <path d=\"M8 12H3\" />",
  "square": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" />",
  "mic": "<path d=\"M12 19v3\" /> <path d=\"M19 10v2a7 7 0 0 1-14 0v-2\" /> <rect x=\"9\" y=\"2\" width=\"6\" height=\"13\" rx=\"3\" />",
  "search": "<path d=\"m21 21-4.34-4.34\" /> <circle cx=\"11\" cy=\"11\" r=\"8\" />",
  "download": "<path d=\"M12 15V3\" /> <path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\" /> <path d=\"m7 10 5 5 5-5\" />",
  "arrow-left-right": "<path d=\"M8 3 4 7l4 4\" /> <path d=\"M4 7h16\" /> <path d=\"m16 21 4-4-4-4\" /> <path d=\"M20 17H4\" />",
  "redo-2": "<path d=\"m15 14 5-5-5-5\" /> <path d=\"M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13\" />",
  "undo-2": "<path d=\"M9 14 4 9l5-5\" /> <path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11\" />",
  "save": "<path d=\"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z\" /> <path d=\"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7\" /> <path d=\"M7 3v4a1 1 0 0 0 1 1h7\" />",
  "external-link": "<path d=\"M15 3h6v6\" /> <path d=\"M10 14 21 3\" /> <path d=\"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6\" />",
  "triangle-alert": "<path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\" /> <path d=\"M12 9v4\" /> <path d=\"M12 17h.01\" />",
  "refresh-ccw": "<path d=\"M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\" /> <path d=\"M3 3v5h5\" /> <path d=\"M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16\" /> <path d=\"M16 16h5v5\" />",
  "circle-x": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m15 9-6 6\" /> <path d=\"m9 9 6 6\" />",
  "circle-check": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"m16 9-5.5 5.5L8 12\" />",
  "circle-alert": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <line x1=\"12\" x2=\"12\" y1=\"8\" y2=\"12\" /> <line x1=\"12\" x2=\"12.01\" y1=\"16\" y2=\"16\" />",
  "circle-dot": "<circle cx=\"12\" cy=\"12\" r=\"1\" /> <circle cx=\"12\" cy=\"12\" r=\"10\" />",
  "circle-help": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5\" /> <path d=\"M12 17h.01\" />",
  "bot": "<path d=\"M12 8V4H8\" /> <rect width=\"16\" height=\"12\" x=\"4\" y=\"8\" rx=\"2\" /> <path d=\"M2 14h2\" /> <path d=\"M20 14h2\" /> <path d=\"M15 13v2\" /> <path d=\"M9 13v2\" />",
  "heart": "<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\" />",
  "copy": "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\" /> <path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\" />",
  "trash-2": "<path d=\"M10 11v6\" /> <path d=\"M14 11v6\" /> <path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\" /> <path d=\"M3 6h18\" /> <path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\" />",
  "loader-pinwheel": "<path d=\"M17 3.34A5 5 0 1 1 12 12a5 5 0 1 0-5 8.66\" /> <path d=\"M22 12a5 5 0 0 1-10 0 5 5 0 0 0-10 0\" /> <path d=\"M7 3.34A5 5 0 1 1 12 12a5 5 0 1 0 5 8.66\" /> <circle cx=\"12\" cy=\"12\" r=\"10\" />",
  "audio-lines": "<path d=\"M2 10v3\" /> <path d=\"M6 6v11\" /> <path d=\"M10 3v18\" /> <path d=\"M14 8v7\" /> <path d=\"M18 5v13\" /> <path d=\"M22 10v3\" />",
  "image": "<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\" /> <circle cx=\"9\" cy=\"9\" r=\"2\" /> <path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\" />",
  "pencil-line": "<path d=\"M13 21h8\" /> <path d=\"m15 5 4 4\" /> <path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" />",
  "arrow-up": "<path d=\"m5 12 7-7 7 7\" /> <path d=\"M12 19V5\" />",
  "arrow-right": "<path d=\"M5 12h14\" /> <path d=\"m12 5 7 7-7 7\" />",
  "arrow-up-right": "<path d=\"M7 7h10v10\" /> <path d=\"M7 17 17 7\" />",
  "chevron-right": "<path d=\"m9 18 6-6-6-6\" />",
  "chevron-down": "<path d=\"m6 9 6 6 6-6\" />",
  "gauge": "<path d=\"m12 14 4-4\" /> <path d=\"M3.34 19a10 10 0 1 1 17.32 0\" />",
  "activity": "<path d=\"M22 12h-2.48a2 2 0 0 0-1.93 1.46l-2.35 8.36a.25.25 0 0 1-.48 0L9.24 2.18a.25.25 0 0 0-.48 0l-2.35 8.36A2 2 0 0 1 4.49 12H2\" />",
  "clock": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"M12 6v6l4 2\" />",
  "inbox": "<polyline points=\"22 12 16 12 14 15 10 15 8 12 2 12\" /> <path d=\"M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11\" />",
  "check-check": "<path d=\"M18 6 7 17l-5-5\" /> <path d=\"m22 10-7.5 7.5L13 16\" />",
  "message-square": "<path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\" />",
  "send": "<path d=\"M10.03 15.76a3 3 0 0 0-1.8-1.8l-5.71-2.08a1 1 0 0 1 .1-1.8l17-7a1 1 0 0 1 1.3 1.3l-7 17a1 1 0 0 1-1.86-.04z\" /> <path d=\"M20.7 3.3 9.34 14.66\" />",
  "book-open": "<path d=\"M12 5v16\" /> <path d=\"M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z\" />",
  "calendar-clock": "<path d=\"M16 2v3\" /> <path d=\"M17 15.5v1.7l1 .625\" /> <path d=\"M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935\" /> <path d=\"M3 9h9.873\" /> <path d=\"M8 2v3\" /> <circle cx=\"17\" cy=\"17\" r=\"5\" />",
  "wand-sparkles": "<path d=\"m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72\" /> <path d=\"m14 7 3 3\" /> <path d=\"M5 6v4\" /> <path d=\"M19 14v4\" /> <path d=\"M10 2v2\" /> <path d=\"M7 8H3\" /> <path d=\"M21 16h-4\" /> <path d=\"M11 3H9\" />",
  "circle-plus": "<circle cx=\"12\" cy=\"12\" r=\"10\" /> <path d=\"M8 12h8\" /> <path d=\"M12 8v8\" />",
  "coins": "<path d=\"M13.744 17.736a6 6 0 1 1-7.48-7.48\" /> <path d=\"M15 6h1v4\" /> <path d=\"m6.134 14.768.866-.5 2 3.464\" /> <circle cx=\"16\" cy=\"8\" r=\"6\" />",
  "meh": "<path d=\"M15 10V9\" /> <path d=\"M8 16h8\" /> <path d=\"M9 10V9\" /> <circle cx=\"12\" cy=\"12\" r=\"10\" />",
  "list-filter": "<path d=\"M2 5h20\" /> <path d=\"M6 12h12\" /> <path d=\"M9 19h6\" />",
  "quote": "<path d=\"M16 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z\" /> <path d=\"M5 3a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2 1 1 0 0 1 1 1v1a2 2 0 0 1-2 2 1 1 0 0 0-1 1v2a1 1 0 0 0 1 1 6 6 0 0 0 6-6V5a2 2 0 0 0-2-2z\" />",
  "pencil": "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" /> <path d=\"m15 5 4 4\" />"
};

  var CUSTOM = {
  "quote-studio": "<rect x=\"3\" y=\"4.5\" width=\"18\" height=\"14.5\" rx=\"3\"/><path class=\"lq-ico-violet\" d=\"M8 9.5h3v2.8c0 1.5-.8 2.5-2.1 3\"/><path class=\"lq-ico-violet\" d=\"M13.8 9.5h3v2.8c0 1.5-.8 2.5-2.1 3\"/><path class=\"lq-ico-accent\" d=\"M18.8 1.6l.55 1.35 1.35.55-1.35.55-.55 1.35-.55-1.35-1.35-.55 1.35-.55Z\"/>",
  "ai-studio": "<path d=\"M20.5 11.5a7.5 7.5 0 0 1-7.5 7.5H8.2L3.5 21l1.3-4.2A7.5 7.5 0 1 1 20.5 11.5Z\"/><path class=\"lq-ico-violet\" d=\"M11.8 7.4l1.05 2.65 2.65 1.05-2.65 1.05-1.05 2.65-1.05-2.65-2.65-1.05 2.65-1.05Z\"/><circle class=\"lq-ico-accent-dot\" cx=\"16.6\" cy=\"8.4\" r=\".9\"/>",
  "quote-universe": "<circle cx=\"12\" cy=\"12\" r=\"2.2\"/><ellipse cx=\"12\" cy=\"12\" rx=\"9.2\" ry=\"4.1\" transform=\"rotate(-24 12 12)\"/><ellipse cx=\"12\" cy=\"12\" rx=\"9.2\" ry=\"4.1\" transform=\"rotate(44 12 12)\" opacity=\".55\"/><path class=\"lq-ico-accent\" d=\"M18.6 4.2l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6Z\"/>",
  "analytics": "<path d=\"M3.5 20.5h17\"/><path d=\"M6.5 20.5v-6M11.5 20.5V9.5M16.5 20.5V4.5\" opacity=\".55\"/><path class=\"lq-ico-accent\" d=\"M5.5 10l4.2-3.3 3.4 2 4.8-4.2\"/><path class=\"lq-ico-accent\" d=\"M14.7 4.5h3.4V8\"/>",
  "designer-studio": "<path d=\"M4 8V5.2A1.2 1.2 0 0 1 5.2 4H8M16 4h2.8A1.2 1.2 0 0 1 20 5.2V8M20 16v2.8a1.2 1.2 0 0 1-1.2 1.2H16M8 20H5.2A1.2 1.2 0 0 1 4 18.8V16\"/><path d=\"M14.8 6.2l3 3L8.6 18.4l-4 1 1-4Z\"/><path class=\"lq-ico-violet\" d=\"M13 8l3 3M8.2 15.2l.7.7\"/>",
  "bluesky-queue": "<path d=\"M5 4.5h14a2 2 0 0 1 2 2V15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2Z\"/><path d=\"M3 11.5h4.4l1.3 2h6.6l1.3-2H21\"/><path class=\"lq-ico-blue\" d=\"M8.5 8h7\"/><circle class=\"lq-ico-fill-blue\" cx=\"18.5\" cy=\"18.3\" r=\"3.4\"/><path class=\"lq-ico-on-blue\" d=\"M17.1 18.3l1 1 1.8-1.9\"/>",
  "archive": "<rect x=\"3.5\" y=\"4\" width=\"17\" height=\"16\" rx=\"2.5\"/><path d=\"M3.5 8.5h17M8 12.5h3.5\"/><circle cx=\"15.7\" cy=\"14.5\" r=\"2.9\"/><path class=\"lq-ico-accent\" d=\"M15.7 13.1v1.6l1.1.6\"/>",
  "explore": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path class=\"lq-ico-accent\" d=\"M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1Z\"/><circle cx=\"12\" cy=\"12\" r=\"1\"/>",
  "achievements": "<path d=\"M7 4h10v4.5a5 5 0 0 1-10 0Z\"/><path d=\"M7 6H4.2v1.2A3.2 3.2 0 0 0 7.4 10.4M17 6h2.8v1.2a3.2 3.2 0 0 1-3.2 3.2\"/><path d=\"M12 13.5V17M8.5 20h7M10 17h4\"/><path class=\"lq-ico-accent\" d=\"M12 6.2l.9 1.8 2 .3-1.4 1.4.3 2-1.8-1-1.8 1 .3-2-1.4-1.4 2-.3Z\"/>",
  "quote-battle": "<path d=\"M14.5 17.5L3 6V3h3l11.5 11.5\"/><path d=\"M13 19l6-6M16 16l4 4M19 21l2-2\"/><path class=\"lq-ico-accent\" d=\"M14.5 6.5L18 3h3v3l-3.5 3.5\"/><path d=\"M5 14l4 4M7 17l-3 3M3 19l2 2\"/>",
  "daily-oracle": "<circle cx=\"12\" cy=\"10.8\" r=\"6.3\"/><path d=\"M6.8 17.2h10.4M8.5 20h7\"/><path class=\"lq-ico-violet\" d=\"M12 6.8l1 2.1 2.2.8-2.2.9-1 2.1-1-2.1-2.2-.9 2.2-.8Z\"/><circle class=\"lq-ico-accent-dot\" cx=\"4.8\" cy=\"6\" r=\".9\"/><circle class=\"lq-ico-accent-dot\" cx=\"19.2\" cy=\"7.4\" r=\".75\"/>",
  "word-cloud": "<path d=\"M7 18.5a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 9.6a4.5 4.5 0 0 1 .5 8.9Z\"/><path class=\"lq-ico-blue\" d=\"M8.8 12.2h2.5M12.8 12.2h2.5M8.8 15h6.4\"/>"
};

  var ILLUSTRATIONS = {
  "shelf": {
    "vb": "0 0 180 112",
    "body": "<circle class=\"lq-ill-soft\" cx=\"126\" cy=\"50\" r=\"38\"/><circle cx=\"132\" cy=\"42\" r=\"28\" stroke-dasharray=\"2 6\" opacity=\".55\"/><rect class=\"lq-ill-card\" x=\"22\" y=\"28\" width=\"84\" height=\"58\" rx=\"10\" transform=\"rotate(-6 64 57)\"/><rect class=\"lq-ill-card\" x=\"44\" y=\"22\" width=\"90\" height=\"64\" rx=\"11\"/><path class=\"lq-ill-accent\" d=\"M66 42h20M66 51h34M66 60h27M66 69h18\"/><path class=\"lq-ill-violet\" d=\"M105 34l3.2-5 3.2 5-3.2 5Z\"/><circle class=\"lq-ill-accent\" cx=\"150\" cy=\"76\" r=\"3\"/><path class=\"lq-ill-blue\" d=\"M30 103c20-6 42-6 62 0s40 6 58 0\"/>"
  },
  "empty-queue": {
    "vb": "0 0 140 96",
    "body": "<ellipse class=\"lq-ill-soft\" cx=\"70\" cy=\"80\" rx=\"46\" ry=\"8\"/><rect class=\"lq-ill-card\" x=\"25\" y=\"18\" width=\"90\" height=\"54\" rx=\"11\"/><path d=\"M25 48h24l6 9h30l6-9h24\"/><path class=\"lq-ill-blue\" d=\"M49 33h42M55 41h30\"/><circle class=\"lq-ill-fill-blue\" cx=\"110\" cy=\"22\" r=\"10\"/><path class=\"lq-ill-on-blue\" d=\"M105.5 22l3 3 5.5-6\"/>"
  },
  "empty-archive": {
    "vb": "0 0 140 96",
    "body": "<ellipse class=\"lq-ill-soft\" cx=\"70\" cy=\"80\" rx=\"44\" ry=\"7\"/><rect class=\"lq-ill-card\" x=\"32\" y=\"30\" width=\"76\" height=\"46\" rx=\"9\"/><path d=\"M32 44h76M48 22h44v8H48z\"/><circle cx=\"70\" cy=\"57\" r=\"13\"/><path class=\"lq-ill-accent\" d=\"M70 50v7l4.5 2.5\"/><path class=\"lq-ill-violet\" d=\"M114 20l2 4 4 2-4 2-2 4-2-4-4-2 4-2Z\"/>"
  },
  "empty-hall": {
    "vb": "0 0 140 96",
    "body": "<ellipse class=\"lq-ill-soft\" cx=\"70\" cy=\"84\" rx=\"42\" ry=\"6\"/><path class=\"lq-ill-card\" d=\"M48 20h44v18a22 22 0 0 1-44 0Z\"/><path d=\"M48 26H34v5a13 13 0 0 0 14 13M92 26h14v5A13 13 0 0 1 92 44\"/><path d=\"M70 60v12M54 78h32M60 72h20\"/><path class=\"lq-ill-accent\" d=\"M70 27l3.6 7.3 8 1.2-5.8 5.6 1.4 8-7.2-3.8-7.2 3.8 1.4-8-5.8-5.6 8-1.2Z\"/>"
  },
  "empty-designs": {
    "vb": "0 0 140 96",
    "body": "<ellipse class=\"lq-ill-soft\" cx=\"70\" cy=\"82\" rx=\"44\" ry=\"6\"/><rect class=\"lq-ill-card\" x=\"28\" y=\"18\" width=\"84\" height=\"60\" rx=\"10\"/><path d=\"M44 34h32M44 45h44M44 56h24\"/><path class=\"lq-ill-violet\" d=\"M86 56l16-16 7 7-16 16-9 2Z\"/><circle class=\"lq-ill-accent\" cx=\"116\" cy=\"22\" r=\"3.5\"/>"
  },
  "empty-search": {
    "vb": "0 0 140 96",
    "body": "<ellipse class=\"lq-ill-soft\" cx=\"70\" cy=\"82\" rx=\"44\" ry=\"6\"/><circle class=\"lq-ill-card\" cx=\"62\" cy=\"44\" r=\"24\"/><path class=\"lq-ill-accent\" d=\"M80 62l18 18\"/><path class=\"lq-ill-violet\" d=\"M52 44h20M62 34v20\"/><path class=\"lq-ill-blue\" d=\"M24 80h32M102 24h14\"/>"
  },
  "empty-chat": {
    "vb": "0 0 140 96",
    "body": "<ellipse class=\"lq-ill-soft\" cx=\"70\" cy=\"84\" rx=\"44\" ry=\"6\"/><path class=\"lq-ill-card\" d=\"M34 20h72a10 10 0 0 1 10 10v26a10 10 0 0 1-10 10H64L46 78V66H34a10 10 0 0 1-10-10V30a10 10 0 0 1 10-10Z\"/><path class=\"lq-ill-violet\" d=\"M70 32l3.8 8.7 8.7 3.8-8.7 3.8L70 57l-3.8-8.7L57.5 44.5l8.7-3.8Z\"/>"
  }
};

  var FALLBACK = LUCIDE["circle-dot"];
  var ALIASES = {
    "mood-generator": "quote-studio",
    "moods": "sparkles",
    "favourite": "star",
    "favorite": "star",
    "warning": "triangle-alert",
    "alert": "triangle-alert",
    "check-circle": "circle-check",
    "x-circle": "circle-x",
    "spinner": "loader-pinwheel",
    "stop": "square",
    "record": "mic",
    "refresh": "refresh-ccw",
    "retry": "refresh-ccw"
  };

  function escAttr(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function normalizeName(name) {
    var n = String(name || "").trim();
    return ALIASES[n] || n;
  }

  function resolveBody(name) {
    var n = normalizeName(name);
    if (CUSTOM[n]) return CUSTOM[n];
    if (LUCIDE[n]) return LUCIDE[n];
    return FALLBACK;
  }

  function render(name, opts) {
    if (opts == null) opts = {};
    else if (typeof opts === "number") opts = { size: opts };
    else if (typeof opts === "string") opts = { className: opts };
    var n = normalizeName(name);
    var size = opts.size || 18;
    var cls = ["lq-icon", "lq-icon-" + n, opts.className || ""].filter(Boolean).join(" ");
    var label = opts.label || opts.title || "";
    var sw = opts.strokeWidth || 1.8;
    var body = resolveBody(n);
    var a11y = label
      ? 'role="img" aria-label="' + escAttr(label) + '"'
      : 'aria-hidden="true"';
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" class="' + escAttr(cls) + '" width="' + size + '" height="' + size +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + sw +
      '" stroke-linecap="round" stroke-linejoin="round" ' + a11y + ' focusable="false" data-icon="' + escAttr(n) + '">' +
      body +
      "</svg>"
    );
  }

  function illustration(name, opts) {
    if (opts == null) opts = {};
    else if (typeof opts === "number") opts = { className: opts };
    var key = String(name || "");
    var def = ILLUSTRATIONS[key] || ILLUSTRATIONS["shelf"];
    var cls = ["lq-illustration", "lq-illustration-" + key, opts.className || ""].filter(Boolean).join(" ");
    var label = opts.label || "";
    var a11y = label
      ? 'role="img" aria-label="' + escAttr(label) + '"'
      : 'aria-hidden="true"';
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" class="' + escAttr(cls) + '" viewBox="' + def.vb +
      '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ' +
      a11y + ' focusable="false">' + def.body + "</svg>"
    );
  }

  function hydrate(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var els = scope.querySelectorAll("[data-lq-icon]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.getAttribute("data-lq-icon-done") === "1") continue;
      var name = el.getAttribute("data-lq-icon");
      if (!name) continue;
      var size = Number(el.getAttribute("data-lq-icon-size")) || 16;
      var label = el.getAttribute("data-lq-icon-label") || "";
      var cls = el.getAttribute("data-lq-icon-class") || "";
      el.innerHTML = render(name, { size: size, label: label, className: cls });
      el.setAttribute("data-lq-icon-done", "1");
    }
  }

  window.LemoIcon = render;
  window.LemoIllustration = illustration;
  window.LemoIcons = {
    render: render,
    icon: render,
    illustration: illustration,
    hydrate: hydrate,
    has: function (name) { var n = normalizeName(name); return Boolean(CUSTOM[n] || LUCIDE[n]); },
    names: function () { return Object.keys(LUCIDE).concat(Object.keys(CUSTOM)); },
    custom: Object.keys(CUSTOM),
    illustrations: Object.keys(ILLUSTRATIONS)
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { hydrate(document); });
  } else {
    hydrate(document);
  }
})();

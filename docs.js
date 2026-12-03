/* Browser-only document reader for YatraSwasthya.
   Reads passport / vaccination certificate / prescription files ON THIS DEVICE.
   Nothing is uploaded. pdf.js and Tesseract.js are loaded from a CDN only when needed.
   Output is always a *suggestion* for the person to review and confirm.
   Passport numbers and other ID numbers are deliberately never extracted or stored. */
(function () {
  "use strict";

  const CDN = {
    pdf: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js",
    pdfWorker: "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js",
    ocr: "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js",
  };
  const loaded = {};

  function loadScript(src) {
    if (loaded[src]) return loaded[src];
    loaded[src] = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src="' + src + '"]');
      if (existing) {
        if (existing.dataset.loaded === "1") return resolve();
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () => reject(new Error("Could not load the reading library.")));
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => { s.dataset.loaded = "1"; resolve(); };
      s.onerror = () => reject(new Error("Could not load the reading library. Check your connection. The file itself is never uploaded."));
      document.head.appendChild(s);
    });
    return loaded[src];
  }

  async function pdfToText(file, onProgress) {
    await loadScript(CDN.pdf);
    const pdfjs = window.pdfjsLib;
    if (!pdfjs) throw new Error("PDF reader did not start.");
    try { pdfjs.GlobalWorkerOptions.workerSrc = CDN.pdfWorker; } catch (_) {}
    const data = new Uint8Array(await file.arrayBuffer());
    let doc;
    try {
      doc = await pdfjs.getDocument({ data, disableFontFace: true, isEvalSupported: false }).promise;
    } catch (e) {
      throw new Error("That PDF could not be opened. It may be password-protected or damaged.");
    }
    const pages = Math.min(doc.numPages || 1, 12);
    const parts = [];
    for (let i = 1; i <= pages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = "";
      for (const it of content.items) {
        line += String(it.str || "");
        line += it.hasEOL ? "\n" : " ";
      }
      parts.push(line);
      if (onProgress) onProgress(i / pages);
    }
    try { doc.destroy(); } catch (_) {}
    if (doc.numPages > pages) parts.push("\n[Only the first " + pages + " pages were read.]");
    return parts.join("\n");
  }

  async function imageToText(file, onProgress) {
    await loadScript(CDN.ocr);
    const T = window.Tesseract;
    if (!T || typeof T.recognize !== "function") throw new Error("Image reader did not start.");
    const out = await T.recognize(file, "eng", {
      logger: (m) => { if (onProgress && m && typeof m.progress === "number") onProgress(m.progress); },
    });
    return (out && out.data && out.data.text) || "";
  }

  /* ---------- parsing (pure, local) ---------- */

  const DATE_RE = /\b(\d{1,2})[\/.\- ](\d{1,2})[\/.\- ](\d{4})\b|\b(\d{4})-(\d{2})-(\d{2})\b|\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{4})\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/gi;
  const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };

  function parseDateMatch(m) {
    let y, mo, d;
    if (m[1] != null) {
      let a = Number(m[1]), b = Number(m[2]);
      y = Number(m[3]);
      // Prefer DD/MM unless the first number cannot be a day.
      if (a > 12 && b <= 12) { d = a; mo = b; }
      else if (b > 12 && a <= 12) { d = b; mo = a; }
      else { d = a; mo = b; }
    } else if (m[4] != null) {
      y = Number(m[4]); mo = Number(m[5]); d = Number(m[6]);
    } else if (m[7] != null) {
      d = Number(m[7]); mo = MONTHS[m[8].slice(0, 3).toLowerCase()] + 1; y = Number(m[9]);
    } else {
      mo = MONTHS[m[10].slice(0, 3).toLowerCase()] + 1; d = Number(m[11]); y = Number(m[12]);
    }
    if (!(y >= 1900 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null;
    if (dt.getTime() > Date.now() + 864e5) return null;
    return { iso: y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0"), date: dt };
  }

  function findDates(text) {
    const out = [];
    DATE_RE.lastIndex = 0;
    let m;
    while ((m = DATE_RE.exec(text)) !== null) {
      const p = parseDateMatch(m);
      if (p) out.push({ index: m.index, iso: p.iso, date: p.date });
      if (out.length > 120) break;
    }
    return out;
  }

  function nearestDate(dates, index, maxGap) {
    let best = null, bestGap = Infinity, after = null, afterGap = Infinity;
    for (const d of dates) {
      const gap = d.index - index;
      if (gap >= 0 && gap < afterGap) { afterGap = gap; after = d; }
      const abs = Math.abs(gap);
      if (abs < bestGap) { bestGap = abs; best = d; }
    }
    const limit = maxGap || 180;
    if (after && afterGap <= limit) return after.iso;
    return best && bestGap <= limit ? best.iso : "";
  }

  function ageGroupFor(dt) {
    const years = (Date.now() - dt.getTime()) / (365.25 * 864e5);
    if (years < 0.75) return "infant";
    if (years < 18) return "child";
    if (years < 60) return "adult";
    return "senior";
  }

  function cleanName(s) {
    let v = String(s || "").replace(/[^A-Za-z.' -]/g, " ").replace(/\s+/g, " ").trim();
    // Cut off the next field if OCR kept it on the same line.
    v = v.replace(/\s*\b(date|birth|place|nationality|sex|passport|issue|expiry|signature|authority|code)\b[\s\S]*$/i, "").trim();
    if (v.length < 2 || v.length > 70) return "";
    if (/\b(passport|republic|india|government|nationality|date|birth|sex|male|female|place|issue|expiry|signature|holder|type|code|authority)\b/i.test(v)) return "";
    return v;
  }

  function findName(text) {
    const surname = text.match(/(?:surname|last\s*name|family\s*name)\s*[:\-]?\s*([A-Z][A-Za-z.' -]{1,40})/i);
    const given = text.match(/(?:given\s*name(?:\(s\)|s)?|first\s*name|forename[s]?)\s*[:\-]?\s*([A-Z][A-Za-z.' -]{1,50})/i);
    const label = text.match(/(?:^|\n)\s*(?:full\s*name|name\s*of\s*(?:holder|traveller|traveler)|name)\s*[:\-]\s*([A-Za-z][A-Za-z.' -]{2,60})/i);
    const parts = [];
    if (given) { const g = cleanName(given[1]); if (g) parts.push(g); }
    if (surname) { const s = cleanName(surname[1]); if (s) parts.push(s); }
    if (parts.length) return parts.join(" ");
    if (label) { const n = cleanName(label[1]); if (n) return n; }
    // Passport machine-readable zone: P<IND<SURNAME<<GIVEN<NAMES<<<<
    const mrz = text.match(/P<[A-Z]{3}([A-Z<]{4,44})/);
    if (mrz) {
      const raw = mrz[1].replace(/</g, " ").replace(/\s+/g, " ").trim();
      const n = cleanName(raw);
      if (n) return n;
    }
    return "";
  }

  const VACCINES = [
    ["yf", "Yellow fever", /yellow\s*fever|stamaril|yf\s*vaccin/i],
    ["polio", "Polio (IPV/OPV)", /\bpolio\b|\bipv\b|\bopv\b|poliomyelitis/i],
    ["typhoid", "Typhoid", /typhoid|typbar|\btcv\b|\bvips\b|ty21a/i],
    ["hepa", "Hepatitis A", /hepatitis\s*a\b|\bhav\b|havrix|avaxim/i],
    ["hepb", "Hepatitis B", /hepatitis\s*b\b|\bhbv\b|engerix|engrix/i],
    ["rabies", "Rabies", /rabies|rabipur|verorab/i],
    ["mening", "Meningococcal", /meningococc|menacwy|menveo|nimenrix|quadrivalent/i],
    ["cholera", "Cholera", /cholera|dukoral|shanchol|euvichol/i],
    ["mmr", "MMR (measles, mumps, rubella)", /\bmmr\b|measles|mumps|rubella/i],
    ["tdap", "Tetanus / diphtheria / pertussis", /\btdap\b|\btd\b|tetanus|diphtheria|pertussis/i],
    ["je", "Japanese encephalitis", /japanese\s*encephalitis|jenvac|\bje\b/i],
    ["hpv", "HPV", /\bhpv\b|human\s*papilloma/i],
    ["influenza", "Influenza (flu)", /influenza|flu\s*vaccin/i],
    ["varicella", "Varicella (chickenpox)", /varicella|chickenpox/i],
    ["pcv", "Pneumococcal", /pneumococcal|\bpcv\b/i],
  ];

  function findVaccines(text) {
    const dates = findDates(text);
    const out = [];
    const seen = new Set();
    for (const [key, name, re] of VACCINES) {
      re.lastIndex = 0;
      const m = re.exec(text);
      if (!m || seen.has(key)) continue;
      seen.add(key);
      out.push({ key, name, date: nearestDate(dates, m.index, 200), confidence: "best effort" });
    }
    return out.slice(0, 12);
  }

  const CONDITIONS = [
    ["Asthma", /asthma/i],
    ["COPD", /\bcopd\b|chronic\s*obstructive/i],
    ["Diabetes", /diabet/i],
    ["Hypertension", /hypertens|high\s*blood\s*pressure/i],
    ["Heart disease", /heart\s*disease|cardiac|coronary|ischemic\s*heart/i],
    ["Kidney disease", /kidney\s*disease|renal\s*(failure|disease)|ckd/i],
    ["Liver disease", /liver\s*disease|hepatitis\s*[bc]\s*(infection|positive)|cirrhosis/i],
    ["Epilepsy", /epilep|seizure/i],
    ["Thyroid disorder", /thyroid|hypothyroid|hyperthyroid/i],
    ["Cancer", /cancer|malignan|tumou?r/i],
    ["Immunosuppression", /immunosuppress|immunocompromis|\bhiv\b|transplant|chemotherapy|dialysis/i],
    ["Pregnancy", /pregnan/i],
  ];

  function findConditions(text) {
    const out = [];
    for (const [name, re] of CONDITIONS) if (re.test(text)) out.push(name);
    return out.slice(0, 10);
  }

  const MED_RE = /(?:^|\n)\s*(?:tab|cap|tablet|capsule|inj|syp|syrup|rx|medication|medicine|drug)\b[.:\s-]*([A-Za-z][A-Za-z0-9 /-]{2,40})/gi;
  function findMedicines(text) {
    const out = new Set();
    let m;
    MED_RE.lastIndex = 0;
    while ((m = MED_RE.exec(text)) !== null) {
      const v = String(m[1] || "").replace(/\s+\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|units?)\b[\s\S]*$/i, "").replace(/\s+/g, " ").trim();
      if (v.length >= 2 && !/^(the|and|for|with|dose|daily|twice|once|as|needed)$/i.test(v)) out.add(v);
      if (out.size >= 10) break;
    }
    return [...out];
  }

  function guessType(text) {
    if (/passport|republic\s*of\s*india|surname|given\s*names|machine\s*readable/i.test(text)) return "passport";
    if (/vaccin|immuni|certificate\s*of\s*vaccination|yellow\s*fever/i.test(text)) return "vaccination";
    if (/prescription|\brx\b|tablet|capsule|dosage/i.test(text)) return "prescription";
    return "document";
  }

  function parse(text) {
    const clean = String(text || "").replace(/\r/g, "");
    const dates = findDates(clean);
    const dobMatch = clean.match(/(?:date\s*of\s*birth|birth\s*date|\bdob\b|\bbirth\b)\D{0,20}/i);
    let dob = "";
    if (dobMatch) dob = nearestDate(dates, dobMatch.index + dobMatch[0].length, 80);
    if (!dob && dates.length) {
      // No explicit label: use an early plausible birth date only on a passport-like document.
      const early = dates.filter((d) => d.date.getFullYear() <= new Date().getFullYear() - 1).sort((a, b) => a.index - b.index)[0];
      if (early) dob = early.iso;
    }
    let ageGroup = "";
    if (dob) { const d = parseDateMatch(["", dob.slice(8, 10), dob.slice(5, 7), dob.slice(0, 4)]); if (d) ageGroup = ageGroupFor(d.date); }
    return {
      type: guessType(clean),
      name: findName(clean),
      dob,
      ageGroup,
      vaccines: findVaccines(clean),
      conditions: findConditions(clean),
      medicines: findMedicines(clean),
      text: clean,
    };
  }

  async function extract(file, onProgress) {
    if (!file) throw new Error("No file selected.");
    const name = String(file.name || "").toLowerCase();
    const type = String(file.type || "");
    const isPdf = type === "application/pdf" || /\.pdf$/.test(name);
    const isImage = /^image\//.test(type) || /\.(png|jpe?g|webp|bmp|tiff?)$/.test(name);
    if (!isPdf && !isImage) throw new Error("Please choose a PDF or an image file.");
    if (file.size > 15 * 1024 * 1024) throw new Error("That file is larger than 15 MB. Try a smaller scan or photo.");
    if (onProgress) onProgress(0.02);
    const text = isPdf ? await pdfToText(file, onProgress) : await imageToText(file, onProgress);
    if (onProgress) onProgress(1);
    if (!text || text.replace(/\s/g, "").length < 25) throw new Error("No readable text was found. The scan may be blurry, cropped or image-only. Try a clearer photo or a text-based PDF, or enter details manually.");
    const result = parse(text);
    result.fileName = file.name || "document";
    result.charCount = text.replace(/\s/g, "").length;
    return result;
  }

  window.DOCS = { extract, parse };
})();

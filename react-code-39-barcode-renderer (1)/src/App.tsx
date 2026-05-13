// @ts-nocheck
import { useState, useRef, useEffect, useCallback, useMemo, forwardRef } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  LayoutDashboard,
  Package,
  Tag,
  Warehouse,
  Users,
  ShoppingCart,
  Plus,
  Pencil,
  Trash2,
  Search,
  X,
  Menu,
  LogOut,
  Bell,
  Check,
  RefreshCw,
  Boxes,
  Store,
  CircleDollarSign,
  AlertTriangle,
  Printer,
  ScanLine,
  Clock,
  CheckCircle2,
  History,
  Layers,
  Eye,
  ZapIcon,
  ArrowRight,
  Info,
  PackageCheck,
  PackageSearch,
  TrendingUp,
  Hash,
  CircleDot,
  ChevronRight,
  Download,
  Barcode,
  Camera,
  MoreHorizontal,
  Loader2,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType, NotFoundException } from "@zxing/library";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LABEL_SETTINGS_KEY = "aip.labelTemplate";

const LABEL_TEMPLATES = {
  small: { id: "small", name: "Small (50x25mm)", size: "50x25mm", mm: { w: 50, h: 25 }, fields: ["unitId"] },
  standard: { id: "standard", name: "Standard (60x40mm)", size: "60x40mm", mm: { w: 60, h: 40 }, fields: ["productName", "unitId", "status"] },
  detailed: { id: "detailed", name: "Detailed (80x50mm)", size: "80x50mm", mm: { w: 80, h: 50 }, fields: ["productName", "sku", "batchId", "supplier", "price", "unitId", "status"] },
  bulk: { id: "bulk", name: "Bulk Sheet (4x8)", size: "A4", mm: { w: 48, h: 24 }, fields: ["productName", "unitId"] },
  qrcode: { id: "qrcode", name: "QR Code (same data as barcode)", width: "2in", height: "2in", size: "2x2in", mm: { w: 50, h: 50 }, fields: ["qrCode", "unitId"] },
  qrcode_2x3: { id: "qrcode_2x3", name: "QR Code 2x3in", width: "2in", height: "3in", size: "2x3in", mm: { w: 50, h: 76 }, fields: ["qrCode", "productName", "unitId"] },
  qrcode_3x2: { id: "qrcode_3x2", name: "QR Code 3x2in", width: "3in", height: "2in", size: "3x2in", mm: { w: 76, h: 50 }, fields: ["qrCode", "productName", "unitId"] },
  qrcode_bulk: { id: "qrcode_bulk", name: "QR Bulk Sheet (A4 4x8)", size: "A4", mm: { w: 48, h: 24 }, fields: ["qrCode", "unitId"] },
};

const DEFAULT_LABEL_SETTINGS = {
  templateId: "standard",
  fontSize: 11,
  show: {
    productName: true,
    sku: true,
    batchId: true,
    price: true,
    supplier: true,
    unitId: true,
    status: true,
  },
};

const compactBarcodeValue = (raw) => {
  const value = String(raw || "").toUpperCase().trim();
  const parts = value.split("-");
  if (parts.length >= 3) {
    // Keep barcode payload short: BATCH-SERIAL (easier to scan in field).
    return `${parts[parts.length - 2]}-${parts[parts.length - 1]}`;
  }
  return value;
};

const findUnitByScanCode = (units, raw) => {
  const code = String(raw || "").trim().toUpperCase();
  return units.find((u) => {
    const full = String(u.unitId || "").toUpperCase();
    const short = String(u.barcode || compactBarcodeValue(u.unitId)).toUpperCase();
    return code === full || code === short;
  });
};

const readLabelSettings = () => {
  try {
    const raw = localStorage.getItem(LABEL_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_LABEL_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_LABEL_SETTINGS,
      ...parsed,
      show: { ...DEFAULT_LABEL_SETTINGS.show, ...(parsed?.show || {}) },
    };
  } catch {
    return { ...DEFAULT_LABEL_SETTINGS };
  }
};

const saveLabelSettings = (settings) => {
  try {
    localStorage.setItem(LABEL_SETTINGS_KEY, JSON.stringify(settings));
  } catch {}
};

function useBarcodeScanner({ onScan }) {
  const [scanInput, setScanInput] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [isCameraStarting, setIsCameraStarting] = useState(false);
  const [scanningStatus, setScanningStatus] = useState("");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [beepEnabled, setBeepEnabled] = useState(() => {
    try {
      const raw = localStorage.getItem("aip.scanBeepEnabled");
      return raw == null ? true : raw === "true";
    } catch {
      return true;
    }
  });
  const inputRef = useRef(null);
  const videoRef = useRef(null);
  const scannerRef = useRef(null);
  const scannerControlsRef = useRef(null);
  const videoTrackRef = useRef(null);
  const processingRef = useRef(false);
  const notFoundCountRef = useRef(0);
  const onScanRef = useRef(onScan);
  const beepEnabledRef = useRef(beepEnabled);
  const torchOnRef = useRef(false);
  const cameraSupported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    beepEnabledRef.current = beepEnabled;
  }, [beepEnabled]);

  useEffect(() => {
    torchOnRef.current = torchOn;
  }, [torchOn]);

  useEffect(() => {
    try {
      localStorage.setItem("aip.scanBeepEnabled", String(beepEnabled));
    } catch {}
  }, [beepEnabled]);

  const playBeep = useCallback(() => {
    if (!beepEnabledRef.current) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.value = 0.04;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.08);
      osc.onended = () => ctx.close();
    } catch {}
  }, []);

  const focusInput = useCallback((delay = 20) => {
    window.setTimeout(() => inputRef.current?.focus(), delay);
  }, []);

  const stopCameraScanner = useCallback(() => {
    if (videoTrackRef.current && torchOnRef.current) {
      try {
        videoTrackRef.current.applyConstraints({ advanced: [{ torch: false }] });
      } catch {}
    }
    try {
      scannerControlsRef.current?.stop?.();
    } catch {}
    try {
      scannerRef.current?.reset?.();
    } catch {}
    scannerControlsRef.current = null;
    scannerRef.current = null;
    videoTrackRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
    setScanningStatus("");
    notFoundCountRef.current = 0;
    if (videoRef.current?.srcObject) {
      videoRef.current.srcObject.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
  }, []);

  const processScannedValue = useCallback(
    async (raw) => {
      const code = (raw || "").trim().toUpperCase();
      if (!code) {
        setScanInput("");
        focusInput();
        return false;
      }
      if (processingRef.current) return false;
      processingRef.current = true;
      try {
        const ok = await onScanRef.current(code);
        if (ok) playBeep();
        return ok;
      } finally {
        setScanInput("");
        focusInput();
        processingRef.current = false;
      }
    },
    [playBeep, focusInput],
  );

  const handleManualSubmit = useCallback(async () => {
    return processScannedValue(scanInput);
  }, [processScannedValue, scanInput]);

  const closeCameraScanner = useCallback(() => {
    stopCameraScanner();
    setCameraOpen(false);
    setCameraError("");
    focusInput();
  }, [stopCameraScanner, focusInput]);

  const toggleTorch = useCallback(async () => {
    if (!videoTrackRef.current || !torchSupported) return;
    const next = !torchOn;
    try {
      await videoTrackRef.current.applyConstraints({ advanced: [{ torch: next }] });
      setTorchOn(next);
    } catch {
      setCameraError("Flashlight is not available on this device.");
    }
  }, [torchOn, torchSupported]);

  const openCameraScanner = useCallback(async () => {
    if (!cameraSupported) {
      setCameraError("Camera not supported on this device/browser.");
      return;
    }
    setCameraError("");
    setScanningStatus("Starting camera...");
    setCameraOpen(true);
  }, [cameraSupported]);

  useEffect(() => {
    if (!cameraOpen) return;
    let cancelled = false;
    const start = async () => {
      setIsCameraStarting(true);
      await sleep(40);
      if (!videoRef.current || cancelled) {
        setIsCameraStarting(false);
        return;
      }
      try {
        const hints = new Map();
        // Support both linear barcodes and QR so mobile camera can scan either label type.
        hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_39, BarcodeFormat.CODE_128, BarcodeFormat.EAN_13, BarcodeFormat.QR_CODE]);
        hints.set(DecodeHintType.TRY_HARDER, true);
        hints.set(DecodeHintType.ALSO_INVERTED, true);
        const reader = new BrowserMultiFormatReader(hints);
        if (typeof reader.timeBetweenScansMillis === "number") reader.timeBetweenScansMillis = 180;
        if (typeof reader.timeBetweenDecodingAttempts === "number") reader.timeBetweenDecodingAttempts = 120;
        scannerRef.current = reader;
        const handleDecode = async (result, err) => {
          if (result) {
            if (processingRef.current) return;
            setScanningStatus("Barcode detected. Processing...");
            const value = result.getText();
            closeCameraScanner();
            await processScannedValue(value);
            return;
          }
          if (err instanceof NotFoundException) {
            notFoundCountRef.current += 1;
            if (notFoundCountRef.current % 15 === 0) {
              setScanningStatus(`Hold steady over barcode • scanning ${notFoundCountRef.current}`);
            }
            return;
          }
          if (err && !(err instanceof NotFoundException)) {
            setCameraError("Unable to decode barcode. Adjust camera angle or lighting.");
          }
        };

        const constraintsAttempts = [
          { video: { facingMode: { exact: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
          { video: { facingMode: { exact: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
          { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
          { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } } },
        ];
        let controls = null;
        let lastError = null;
        for (const constraints of constraintsAttempts) {
          try {
            controls = await reader.decodeFromConstraints(constraints, videoRef.current, handleDecode);
            break;
          } catch (err) {
            lastError = err;
          }
        }
        if (!controls) throw lastError || new Error("No compatible camera found");
        scannerControlsRef.current = controls;
        setScanningStatus("Hold steady over barcode");

        const track = videoRef.current?.srcObject?.getVideoTracks?.()[0] || null;
        videoTrackRef.current = track;
        if (track && typeof track.getCapabilities === "function") {
          const caps = track.getCapabilities();
          const supportsTorch = !!caps.torch || (Array.isArray(caps.fillLightMode) && caps.fillLightMode.includes("flash"));
          setTorchSupported(supportsTorch);
        }
      } catch {
        setCameraError("Camera permission denied, no rear camera found, or device not supported.");
        setScanningStatus("");
      } finally {
        if (!cancelled) setIsCameraStarting(false);
      }
    };
    start();
    return () => {
      cancelled = true;
      stopCameraScanner();
    };
  }, [cameraOpen, processScannedValue, closeCameraScanner, stopCameraScanner]);

  useEffect(() => {
    focusInput(80);
  }, [focusInput]);

  return {
    scanInput,
    setScanInput,
    inputRef,
    videoRef,
    cameraOpen,
    cameraError,
    isCameraStarting,
    scanningStatus,
    cameraSupported,
    beepEnabled,
    setBeepEnabled,
    handleManualSubmit,
    openCameraScanner,
    closeCameraScanner,
    torchSupported,
    torchOn,
    toggleTorch,
    focusInput,
  };
}

const C39 = {
  "0": "000110100",
  "1": "100100001",
  "2": "001100001",
  "3": "101100000",
  "4": "000110001",
  "5": "100110000",
  "6": "001110000",
  "7": "000100101",
  "8": "100100100",
  "9": "001100100",
  A: "100001001",
  B: "001001001",
  C: "101001000",
  D: "000011001",
  E: "100011000",
  F: "001011000",
  G: "000001101",
  H: "100001100",
  I: "001001100",
  J: "000011100",
  K: "100000011",
  L: "001000011",
  M: "101000010",
  N: "000010011",
  O: "100010010",
  P: "001010010",
  Q: "000000111",
  R: "100000110",
  S: "001000110",
  T: "000010110",
  U: "110000001",
  V: "011000001",
  W: "111000000",
  X: "010010001",
  Y: "110010000",
  Z: "011010000",
  "-": "010000101",
  "*": "010010100",
};

function drawC39(canvas, raw, bW = 1.8, H = 44) {
  const text = compactBarcodeValue(raw)
    .toUpperCase()
    .replace(/[^0-9A-Z\-]/g, "")
    .slice(0, 16) || "ERR";
  const enc = ("*" + text + "*").split("").map((c) => C39[c] || C39["*"]);
  const nW = bW;
  const wW = bW * 2.5;
  const gap = nW;
  let tw = 16;
  for (const s of enc) {
    for (const b of s) tw += b === "1" ? wW : nW;
    tw += gap;
  }
  canvas.width = Math.ceil(tw);
  canvas.height = H + 18;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#0f172a";
  let x = 8;
  for (let i = 0; i < enc.length; i++) {
    for (let j = 0; j < enc[i].length; j++) {
      const w = enc[i][j] === "1" ? wW : nW;
      if (j % 2 === 0) ctx.fillRect(Math.round(x), 2, Math.max(1, Math.round(w)), H);
      x += w;
    }
    x += gap;
  }
  ctx.font = "bold 9px 'Courier New',monospace";
  ctx.textAlign = "center";
  ctx.fillStyle = "#0f172a";
  ctx.fillText(text, canvas.width / 2, H + 13);
}

function BarcodeImg({ code, bW, h, style }) {
  const ref = useRef();
  useEffect(() => {
    if (ref.current) drawC39(ref.current, code, bW || 1.8, h || 44);
  }, [code, bW, h]);
  return <canvas ref={ref} style={{ display: "block", ...style }} />;
}

function makeUnits(productId, productName, sku, batchId, qty) {
  const now = new Date().toISOString();
  return Array.from({ length: qty }, (_, i) => ({
    unitId: `${sku}-${batchId}-${String(i + 1).padStart(4, "0")}`,
    barcode: `${batchId}-${String(i + 1).padStart(4, "0")}`,
    productId,
    productName,
    sku,
    batchId,
    warehouseId: null,
    status: "PENDING",
    createdAt: now,
    confirmedAt: null,
    confirmedBy: null,
    history: [{ event: "CREATED", ts: now, note: `Batch ${batchId} — unit ${i + 1}/${qty} created` }],
  }));
}

function printBarcodeLabels(units, productName, templateId, templateOverrides) {
  const saved = readLabelSettings();
  const settings = {
    ...saved,
    ...(templateOverrides || {}),
    templateId: templateId || templateOverrides?.templateId || saved.templateId,
    show: { ...saved.show, ...(templateOverrides?.show || {}) },
  };
  const template = LABEL_TEMPLATES[settings.templateId] || LABEL_TEMPLATES.standard;
  const container = document.createElement("div");
  container.style.cssText = "position:fixed;left:-9999px;";
  document.body.appendChild(container);

  const makeQrDataUrl = (value) => {
    const mount = document.createElement("div");
    container.appendChild(mount);
    const root = createRoot(mount);
    flushSync(() => {
      root.render(<QRCodeCanvas value={String(value || "")} size={128} level="M" includeMargin />);
    });
    const cv = mount.querySelector("canvas");
    const url = cv?.toDataURL("image/png") || "";
    root.unmount();
    mount.remove();
    return url;
  };

  const imgs = units.map((u) => {
    const payload = u.barcode || u.unitId;
    if (template.fields?.includes("qrCode")) {
      return { ...u, url: makeQrDataUrl(payload), unitId: u.unitId, status: u.status, encoded: payload };
    }
    const cv = document.createElement("canvas");
    container.appendChild(cv);
    drawC39(cv, payload, 1.5, 38);
    return { ...u, url: cv.toDataURL(), unitId: u.unitId, status: u.status, encoded: payload };
  });
  document.body.removeChild(container);
  const baseFont = Number(settings.fontSize || 11);
  const renderLabel = (c) => {
    const show = settings.show || {};
    const barcodeValue = c.encoded || c.barcode || compactBarcodeValue(c.unitId);
    const lines = [];
    if (show.productName && c.productName) lines.push(`<div class="f prod">${c.productName}</div>`);
    if (show.sku && c.sku) lines.push(`<div class="f">SKU: ${c.sku}</div>`);
    if (show.batchId && c.batchId) lines.push(`<div class="f">Batch: ${c.batchId}</div>`);
    if (show.supplier && c.supplier) lines.push(`<div class="f">Supplier: ${c.supplier}</div>`);
    if (show.price && c.price != null) lines.push(`<div class="f">Price: ${fmt(c.price)}</div>`);
    if (show.unitId !== false) lines.push(`<div class="uid">${barcodeValue}</div>`);
    if (show.status && c.status) lines.push(`<div class="st ${c.status}">${c.status}</div>`);
    return `<div class="lbl lbl-${template.id}"><img src="${c.url}"/>${lines.join("")}</div>`;
  };
  let rows = imgs.map(renderLabel).join("");
  // For bulk sheets, print one label per real unit only (no repeating/filling).
  if (template.id === "bulk" || template.id === "qrcode_bulk") {
    rows = imgs.map(renderLabel).join("");
  }
  const pw = window.open("", "_blank", "width=860,height=640");
  if (!pw) return;
  pw.document.write(`<!DOCTYPE html><html><head><title>Labels — ${productName}</title><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:'Courier New',monospace;padding:0;background:#fff}.grid{display:flex;flex-wrap:wrap;gap:6px}.lbl{border:1px solid #ddd;padding:6px;border-radius:4px;text-align:center;background:#fff;page-break-inside:avoid}.lbl img{max-width:100%;display:block;margin:0 auto}.uid{font-size:${Math.max(8, baseFont - 2)}px;font-weight:700;color:#333;margin-top:2px;word-break:break-all}.f{font-size:${Math.max(7, baseFont - 3)}px;color:#475569;line-height:1.2}.prod{font-weight:700;color:#0f172a}.st{font-size:${Math.max(7, baseFont - 3)}px;font-weight:700;margin-top:2px;padding:1px 5px;border-radius:8px;display:inline-block}.lbl-small{width:190px;min-height:88px}.lbl-standard{width:220px;min-height:130px}.lbl-detailed{width:295px;min-height:170px}.lbl-bulk,.lbl-qrcode_bulk{width:23%;min-height:72px;padding:4px}.lbl-qrcode{width:200px;min-height:220px}.lbl-qrcode_2x3{width:200px;min-height:300px}.lbl-qrcode_3x2{width:300px;min-height:200px}.lbl-qrcode img,.lbl-qrcode_2x3 img,.lbl-qrcode_3x2 img,.lbl-qrcode_bulk img{width:120px;height:120px;object-fit:contain}.PENDING{background:#fef3c7;color:#d97706}.IN_STOCK{background:#d1fae5;color:#059669}.SOLD{background:#e0e7ff;color:#4338ca}.RETURN_PENDING{background:#ffedd5;color:#c2410c}.DAMAGED{background:#fee2e2;color:#b91c1c}@media print{@page{margin:0}body{padding:0;margin:0}.grid{gap:2mm}.lbl-bulk,.lbl-qrcode_bulk{width:24.2%;}}</style></head><body><div class="grid">${rows}</div><script>window.onload=()=>window.print();<\/script></body></html>`);
  pw.document.close();
}

function exportSalesCsv(sales) {
  const header = ["saleId", "customer", "phone", "address", "orderSource", "date", "status", "totalAmount", "items"];
  const rows = sales.map((s) => [
    s.id,
    s.customerName,
    s.phone,
    s.address,
    s.orderSource,
    s.saleDate,
    s.status,
    s.totalAmount,
    s.unitIds.join("|"),
  ]);
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `sales-report-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function printSalesReport(sales) {
  const htmlRows = sales
    .map(
      (s) => `<tr><td>${s.id}</td><td>${s.customerName}</td><td>${new Date(s.saleDate).toLocaleString()}</td><td>${s.status}</td><td>${s.unitIds.length}</td><td>${fmt(s.totalAmount)}</td></tr>`,
    )
    .join("");
  const pw = window.open("", "_blank", "width=960,height=720");
  if (!pw) return;
  pw.document.write(`<!doctype html><html><head><title>Sales Report</title><style>body{font-family:Arial,sans-serif;padding:20px}h2{margin:0 0 12px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #ddd;padding:8px;text-align:left}th{background:#f8fafc}</style></head><body><h2>Ammarah Inventory Pro - Sales Report</h2><table><thead><tr><th>Sale ID</th><th>Customer</th><th>Date</th><th>Status</th><th>Items</th><th>Total</th></tr></thead><tbody>${htmlRows}</tbody></table><script>window.onload=()=>window.print();<\/script></body></html>`);
  pw.document.close();
}

const BA = "B240501";
const BB = "B240502";
const BC = "B240503";
const SEED = {
  categories: [
    { id: "C1", name: "Electronics", description: "Gadgets & devices", color: "#6366f1" },
    { id: "C2", name: "Clothing", description: "Apparel & fashion", color: "#ec4899" },
    { id: "C3", name: "Food & Beverage", description: "Consumables", color: "#f59e0b" },
    { id: "C4", name: "Office Supplies", description: "Stationery & tools", color: "#10b981" },
  ],
  warehouses: [
    { id: "W1", name: "Main Warehouse", location: "Kampala, Uganda", capacity: 5000, used: 3200 },
    { id: "W2", name: "North Store", location: "Gulu, Uganda", capacity: 2000, used: 800 },
    { id: "W3", name: "South Depot", location: "Mbarara, Uganda", capacity: 3000, used: 1500 },
  ],
  suppliers: [
    { id: "S1", name: "TechSupply Co.", email: "info@techsupply.com", phone: "+256 700 001", category: "Electronics", status: "Active" },
    { id: "S2", name: "FashionHub Ltd", email: "orders@fashionhub.com", phone: "+256 700 002", category: "Clothing", status: "Active" },
    { id: "S3", name: "FreshGoods Inc.", email: "stock@freshgoods.com", phone: "+256 700 003", category: "Food & Beverage", status: "Inactive" },
    { id: "S4", name: "OfficeWorld", email: "supply@officeworld.com", phone: "+256 700 004", category: "Office Supplies", status: "Active" },
  ],
  products: [
    { id: "P001", name: "Samsung Galaxy Tab", sku: "EL-001", categoryId: "C1", supplierId: "S1", price: 450000, cost: 320000 },
    { id: "P002", name: "USB-C Hub 7-in-1", sku: "EL-002", categoryId: "C1", supplierId: "S1", price: 85000, cost: 50000 },
    { id: "P003", name: "Mens Polo Shirt", sku: "CL-001", categoryId: "C2", supplierId: "S2", price: 35000, cost: 18000 },
    { id: "P004", name: "Womens Sneakers", sku: "CL-002", categoryId: "C2", supplierId: "S2", price: 95000, cost: 60000 },
    { id: "P005", name: "Arabica Coffee 1kg", sku: "FB-001", categoryId: "C3", supplierId: "S3", price: 22000, cost: 14000 },
    { id: "P006", name: "A4 Paper Ream", sku: "OS-001", categoryId: "C4", supplierId: "S4", price: 18000, cost: 10000 },
    { id: "P007", name: "Laptop Stand", sku: "OS-002", categoryId: "C4", supplierId: "S4", price: 55000, cost: 30000 },
    { id: "P008", name: "Wireless Mouse", sku: "EL-003", categoryId: "C1", supplierId: "S1", price: 45000, cost: 25000 },
  ],
  users: [
    { id: "U1", name: "Ammarah", email: "ammarah@inventory.pro", role: "Admin", status: "Active", joined: "2025-01-01" },
    { id: "U2", name: "Karim Ssenteza", email: "karim@inventory.pro", role: "Manager", status: "Active", joined: "2025-03-15" },
    { id: "U3", name: "Fatuma Nakirya", email: "fatuma@inventory.pro", role: "Staff", status: "Active", joined: "2025-06-20" },
    { id: "U4", name: "David Okello", email: "david@inventory.pro", role: "Staff", status: "Inactive", joined: "2025-08-10" },
  ],
  batches: [
    { id: BA, productId: "P001", productName: "Samsung Galaxy Tab", sku: "EL-001", qty: 6, createdAt: new Date(Date.now() - 172800000).toISOString(), supplier: "TechSupply Co.", note: "First shipment" },
    { id: BB, productId: "P001", productName: "Samsung Galaxy Tab", sku: "EL-001", qty: 4, createdAt: new Date(Date.now() - 86400000).toISOString(), supplier: "TechSupply Co.", note: "Second shipment" },
    { id: BC, productId: "P002", productName: "USB-C Hub 7-in-1", sku: "EL-002", qty: 3, createdAt: new Date(Date.now() - 43200000).toISOString(), supplier: "TechSupply Co.", note: "Accessories batch" },
  ],
  units: (() => {
    const baseUnits = [
      ...makeUnits("P001", "Samsung Galaxy Tab", "EL-001", BA, 6),
      ...makeUnits("P001", "Samsung Galaxy Tab", "EL-001", BB, 4).map((u) => ({
        ...u,
        status: "IN_STOCK",
        warehouseId: "W1",
        confirmedAt: new Date(Date.now() - 86400000).toISOString(),
        confirmedBy: "Ammarah",
        history: [...u.history, { event: "CONFIRMED", ts: new Date(Date.now() - 86400000).toISOString(), note: "Scanned at Main Warehouse by Ammarah" }],
      })),
      ...makeUnits("P002", "USB-C Hub 7-in-1", "EL-002", BC, 3),
    ];
    return baseUnits.map((u) => {
      if (u.unitId === "EL-001-B240502-0001") {
        return {
          ...u,
          status: "SOLD",
          history: [...u.history, { event: "SOLD", ts: new Date(Date.now() - 72000000).toISOString(), note: "Sold to customer John Doe (SALE-1001)" }],
        };
      }
      return u;
    });
  })(),
  sales: [
    {
      id: "SALE-1001",
      customerName: "John Doe",
      phone: "+256700111222",
      address: "Kampala",
      orderSource: "Website",
      saleDate: new Date(Date.now() - 72000000).toISOString(),
      status: "Delivered",
      totalAmount: 450000,
      unitIds: ["EL-001-B240502-0001"],
      returnInitiatedAt: null,
      returnConfirmedAt: null,
      history: [{ event: "CREATED", ts: new Date(Date.now() - 72000000).toISOString(), note: "Sale created and delivered" }],
    },
  ],
};

const fmt = (n) => "UGX " + Number(n).toLocaleString();
const fmtD = (s) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const fmtDt = (s) =>
  s ? new Date(s).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

const SC = {
  PENDING: { label: "Pending", color: "#f59e0b", bg: "#fef9c3", icon: Clock },
  IN_STOCK: { label: "In Stock", color: "#10b981", bg: "#d1fae5", icon: CheckCircle2 },
  SOLD: { label: "Sold", color: "#6366f1", bg: "#e0e7ff", icon: ShoppingCart },
  RETURN_PENDING: { label: "Return Pending", color: "#f97316", bg: "#ffedd5", icon: RefreshCw },
  DAMAGED: { label: "Damaged", color: "#ef4444", bg: "#fee2e2", icon: AlertTriangle },
};
const ROLE_C = { Admin: "#6366f1", Manager: "#10b981", Staff: "#64748b" };
const SALE_STATUS = {
  "Pending Delivery": "#f59e0b",
  "In Courier": "#0ea5e9",
  Delivered: "#10b981",
  Cancelled: "#ef4444",
};

const Badge = ({ label, color }) => (
  <span style={{ background: color + "22", color, border: `1px solid ${color}44`, padding: "2px 10px", borderRadius: 20, fontSize: 11, fontWeight: 700, letterSpacing: "0.05em", whiteSpace: "nowrap" }}>
    {label}
  </span>
);

const UnitChip = ({ status }) => {
  const c = SC[status] || SC.PENDING;
  const Icon = c.icon;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, background: c.bg, color: c.color, border: `1px solid ${c.color}44`, padding: "3px 9px", borderRadius: 20, fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>
      <Icon size={10} />
      {c.label}
    </span>
  );
};

const Card = ({ children, style }) => <div style={{ background: "#fff", borderRadius: 16, border: "1px solid #f1f5f9", boxShadow: "0 2px 12px #0000000a", ...style }}>{children}</div>;

const Modal = ({ title, onClose, children, wide }) => (
  <div style={{ position: "fixed", inset: 0, background: "#00000077", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onClick={onClose}>
    <div style={{ background: "#fff", borderRadius: 20, width: "100%", maxWidth: wide ? 820 : 540, maxHeight: "92vh", overflow: "auto", boxShadow: "0 24px 80px #00000040" }} onClick={(e) => e.stopPropagation()}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 24px", borderBottom: "1px solid #f1f5f9", position: "sticky", top: 0, background: "#fff", zIndex: 1 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: "#0f172a" }}>{title}</h2>
        <button onClick={onClose} style={{ background: "none", border: "none", cursor: "pointer", color: "#94a3b8", padding: 4 }}>
          <X size={20} />
        </button>
      </div>
      <div style={{ padding: 24 }}>{children}</div>
    </div>
  </div>
);

const Field = ({ label, children, required, error }) => (
  <div style={{ marginBottom: 16 }}>
    <label style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#64748b", marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.07em" }}>
      {label}
      {required && <span style={{ color: "#ef4444" }}> *</span>}
    </label>
    {children}
    {error && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 4 }}>{error}</div>}
  </div>
);

const Inp = forwardRef(({ style, invalid, ...p }, ref) => (
  <input
    ref={ref}
    {...p}
    style={{ width: "100%", padding: "10px 14px", borderRadius: 10, border: `1.5px solid ${invalid ? "#ef4444" : "#e2e8f0"}`, fontSize: 14, color: "#0f172a", background: "#f8fafc", outline: "none", boxSizing: "border-box", fontFamily: "inherit", ...style }}
    onFocus={(e) => {
      if (!invalid) e.target.style.borderColor = "#6c3bff";
    }}
    onBlur={(e) => {
      e.target.style.borderColor = invalid ? "#ef4444" : "#e2e8f0";
    }}
  />
));

const Sel = ({ value, onChange, children, style, ...p }) => (
  <select {...p} value={value} onChange={onChange} style={{ width: "100%", padding: "10px 14px", borderRadius: 10, border: "1.5px solid #e2e8f0", fontSize: 14, color: "#0f172a", background: "#f8fafc", outline: "none", fontFamily: "inherit", cursor: "pointer", ...style }}>
    {children}
  </select>
);

const Btn = ({ onClick, children, variant = "primary", small, disabled, full }) => {
  const V = {
    primary: { background: "linear-gradient(135deg,#6c3bff,#8b5cf6)", color: "#fff", border: "none", shadow: "0 4px 14px #6c3bff33" },
    success: { background: "linear-gradient(135deg,#10b981,#059669)", color: "#fff", border: "none", shadow: "0 4px 14px #10b98133" },
    danger: { background: "linear-gradient(135deg,#ef4444,#dc2626)", color: "#fff", border: "none", shadow: "0 4px 14px #ef444433" },
    ghost: { background: "transparent", color: "#64748b", border: "1.5px solid #e2e8f0", shadow: "none" },
    amber: { background: "linear-gradient(135deg,#f59e0b,#d97706)", color: "#fff", border: "none", shadow: "0 4px 14px #f59e0b33" },
  };
  const s = V[variant] || V.primary;
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{ ...s, boxShadow: s.shadow, padding: small ? "7px 14px" : "10px 20px", borderRadius: 10, fontSize: small ? 12 : 14, fontWeight: 700, cursor: disabled ? "not-allowed" : "pointer", display: "inline-flex", alignItems: "center", gap: 6, fontFamily: "inherit", opacity: disabled ? 0.5 : 1, width: full ? "100%" : "auto", justifyContent: full ? "center" : "flex-start", transition: "all 0.15s", whiteSpace: "nowrap" }}
    >
      {children}
    </button>
  );
};

const Tbl = ({ cols, rows, renderRow }) => (
  <div style={{ overflowX: "auto" }}>
    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
      <thead>
        <tr style={{ background: "#f8fafc" }}>
          {cols.map((c) => (
            <th key={c} style={{ padding: "10px 16px", textAlign: "left", fontWeight: 700, fontSize: 11, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.07em", whiteSpace: "nowrap" }}>
              {c}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{rows.map((r, i) => renderRow(r, i))}</tbody>
    </table>
  </div>
);

const TR = ({ children, i }) => <tr style={{ borderBottom: "1px solid #f1f5f9", background: i % 2 === 0 ? "#fff" : "#fafafe" }}>{children}</tr>;
const TD = ({ children, bold, mono, color }) => <td style={{ padding: "11px 16px", color: color || (bold ? "#0f172a" : "#475569"), fontWeight: bold ? 700 : 400, whiteSpace: "nowrap", fontFamily: mono ? "monospace" : "inherit" }}>{children}</td>;

function appReducer(state, action) {
  switch (action.type) {
    case "SET_PRODUCTS":
      return { ...state, products: action.v };
    case "SET_CATEGORIES":
      return { ...state, categories: action.v };
    case "SET_WAREHOUSES":
      return { ...state, warehouses: action.v };
    case "SET_SUPPLIERS":
      return { ...state, suppliers: action.v };
    case "SET_USERS":
      return { ...state, users: action.v };
    case "ADD_SALE": {
      const ts = new Date().toISOString();
      const unitIdSet = new Set(action.sale.unitIds);
      const allAvailable = action.sale.unitIds.every((id) => state.units.find((u) => u.unitId === id)?.status === "IN_STOCK");
      if (!allAvailable) return state;
      return {
        ...state,
        sales: [action.sale, ...(state.sales || [])],
        units: state.units.map((u) =>
          !unitIdSet.has(u.unitId)
            ? u
            : {
                ...u,
                status: "SOLD",
                history: [...(u.history || []), { event: "SOLD", ts, note: `Sold to customer ${action.sale.customerName} (${action.sale.id})` }],
              },
        ),
      };
    }
    case "UPDATE_SALE_STATUS": {
      const sale = (state.sales || []).find((s) => s.id === action.saleId);
      if (!sale) return state;
      const ts = new Date().toISOString();
      const isCancelling = action.status === "Cancelled" && sale.status !== "Cancelled";
      const isRevertingCancel = sale.status === "Cancelled" && action.status !== "Cancelled";
      const saleUnitIds = new Set(sale.unitIds || []);
      const allReturnPendingForSale = (sale.unitIds || []).every((id) => state.units.find((u) => u.unitId === id)?.status === "RETURN_PENDING");
      if (isRevertingCancel && !allReturnPendingForSale) return state;

      const nextUnits = state.units.map((u) => {
        if (!saleUnitIds.has(u.unitId)) return u;
        if (isCancelling && u.status === "SOLD") {
          return {
            ...u,
            status: "RETURN_PENDING",
            history: [...(u.history || []), { event: "CANCELLED", ts, note: "Order cancelled. Awaiting return." }],
          };
        }
        if (isRevertingCancel && u.status === "RETURN_PENDING") {
          return {
            ...u,
            status: "SOLD",
            history: [...(u.history || []), { event: "CANCEL_REVERTED", ts, note: "Cancellation reverted before return processing." }],
          };
        }
        return u;
      });

      return {
        ...state,
        units: nextUnits,
        sales: (state.sales || []).map((s) =>
          s.id !== action.saleId
            ? s
            : {
                ...s,
                status: action.status,
                returnInitiatedAt: isCancelling ? ts : isRevertingCancel ? null : s.returnInitiatedAt || null,
                returnConfirmedAt: isRevertingCancel ? null : s.returnConfirmedAt || null,
                history: [...(s.history || []), { event: "STATUS_CHANGED", ts, note: `Sale status updated to ${action.status}` }],
              },
        ),
      };
    }
    case "CONFIRM_RETURN_UNITS": {
      const ts = new Date().toISOString();
      const unitIdSet = new Set(action.unitIds || []);
      const outcome = action.outcome === "DAMAGED" ? "DAMAGED" : "RESTOCK";
      const nextUnits = state.units.map((u) => {
        if (!unitIdSet.has(u.unitId) || u.status !== "RETURN_PENDING") return u;
        if (outcome === "RESTOCK") {
          return {
            ...u,
            status: "IN_STOCK",
            history: [...(u.history || []), { event: "RESTOCKED", ts, note: "Returned in good condition" }],
          };
        }
        return {
          ...u,
          status: "DAMAGED",
          history: [...(u.history || []), { event: "DAMAGED_ON_RETURN", ts, note: "Unfit for restock" }],
        };
      });
      return {
        ...state,
        units: nextUnits,
        sales: (state.sales || []).map((sale) => {
          if (!(sale.unitIds || []).some((id) => unitIdSet.has(id))) return sale;
          const hasPendingReturn = (sale.unitIds || []).some((id) => nextUnits.find((u) => u.unitId === id)?.status === "RETURN_PENDING");
          return {
            ...sale,
            returnConfirmedAt: hasPendingReturn ? sale.returnConfirmedAt || null : ts,
            history: [...(sale.history || []), { event: "RETURN_PROCESSED", ts, note: `${outcome === "RESTOCK" ? "Restocked" : "Marked damaged"} returned units` }],
          };
        }),
      };
    }
    case "ADD_BATCH":
      return { ...state, batches: [...state.batches, action.batch], units: [...state.units, ...action.units] };
    case "UPDATE_BATCH":
      return {
        ...state,
        batches: state.batches.map((b) => (b.id === action.batchId ? { ...b, supplier: action.supplier, note: action.note } : b)),
      };
    case "DELETE_BATCH":
      return {
        ...state,
        batches: state.batches.filter((b) => b.id !== action.batchId),
        units: state.units.filter((u) => u.batchId !== action.batchId),
      };
    case "CONFIRM_UNIT": {
      console.log("[CONFIRM_UNIT]", action);
      if (!action.warehouseId) return state;
      const target = state.units.find((u) => u.unitId === action.unitId);
      if (!target || target.status === "IN_STOCK") return state;
      const ts = new Date().toISOString();
      const wh = state.warehouses.find((w) => w.id === action.warehouseId);
      return {
        ...state,
        units: state.units.map((u) =>
          u.unitId !== action.unitId
            ? u
            : {
                ...u,
                status: "IN_STOCK",
                warehouseId: action.warehouseId,
                confirmedAt: ts,
                confirmedBy: action.by,
                history: [...u.history, { event: "CONFIRMED", ts, note: `Scanned at ${wh?.name || action.warehouseId} by ${action.by}` }],
              },
        ),
      };
    }
    default:
      return state;
  }
}

function DashboardPage({ state, goTo }) {
  const { products, warehouses, suppliers, units } = state;
  const pending = units.filter((u) => u.status === "PENDING").length;
  const inStock = units.filter((u) => u.status === "IN_STOCK").length;
  const totalVal = units
    .filter((u) => u.status === "IN_STOCK")
    .reduce((s, u) => {
      const p = products.find((x) => x.id === u.productId);
      return s + (p?.price || 0);
    }, 0);

  return (
    <div>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 26, fontWeight: 900, color: "#0f172a", letterSpacing: "-0.02em" }}>Welcome back, Ammarah</h1>
        <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 14 }}>Real-time unit-level inventory across all warehouses.</p>
      </div>
      {pending > 0 && (
        <div onClick={() => goTo("scan")} style={{ background: "linear-gradient(135deg,#fffbeb,#fef3c7)", border: "1.5px solid #fcd34d", borderRadius: 14, padding: "13px 20px", marginBottom: 22, display: "flex", alignItems: "center", gap: 14, cursor: "pointer" }}>
          <AlertTriangle size={20} color="#f59e0b" />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, color: "#92400e", fontSize: 14 }}>{pending} units awaiting warehouse scan</div>
            <div style={{ fontSize: 12, color: "#a16207" }}>Click to open Warehouse Scan and confirm received units.</div>
          </div>
          <span style={{ fontSize: 11, color: "#f59e0b", fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
            <CircleDot size={10} />
            Live
          </span>
        </div>
      )}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 14, marginBottom: 24 }}>
        <Card style={{ padding: 16 }}><div style={{ fontWeight: 800 }}>Total Units</div><div style={{ fontSize: 28, fontWeight: 900 }}>{units.length}</div></Card>
        <Card style={{ padding: 16 }}><div style={{ fontWeight: 800 }}>Pending Scan</div><div style={{ fontSize: 28, fontWeight: 900, color: "#f59e0b" }}>{pending}</div></Card>
        <Card style={{ padding: 16 }}><div style={{ fontWeight: 800 }}>In Stock</div><div style={{ fontSize: 28, fontWeight: 900, color: "#10b981" }}>{inStock}</div></Card>
        <Card style={{ padding: 16 }}><div style={{ fontWeight: 800 }}>Stock Value</div><div style={{ fontSize: 28, fontWeight: 900 }}>{"UGX " + (totalVal / 1e6).toFixed(1) + "M"}</div></Card>
        <Card style={{ padding: 16 }}><div style={{ fontWeight: 800 }}>Warehouses</div><div style={{ fontSize: 28, fontWeight: 900 }}>{warehouses.length}</div></Card>
        <Card style={{ padding: 16 }}><div style={{ fontWeight: 800 }}>Active Suppliers</div><div style={{ fontSize: 28, fontWeight: 900 }}>{suppliers.filter((s) => s.status === "Active").length}</div></Card>
      </div>
    </div>
  );
}

function ProductsPage({ state, dispatch, notify }) {
  const { products, categories, suppliers, warehouses, units } = state;
  const [search, setSrch] = useState("");
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [dId, setDId] = useState(null);
  const [unitModal, setUnitModal] = useState(null);
  const [skuError, setSkuError] = useState("");
  const [priceAttemptedNegative, setPriceAttemptedNegative] = useState(false);
  const [costAttemptedNegative, setCostAttemptedNegative] = useState(false);
  const [attemptedSave, setAttemptedSave] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const filtered = products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.toLowerCase().includes(search.toLowerCase()));
  const catName = (id) => categories.find((c) => c.id === id)?.name || "—";
  const supName = (id) => suppliers.find((s) => s.id === id)?.name || "—";

  const openAdd = () => {
    setForm({ name: "", sku: "", categoryId: categories[0]?.id, supplierId: suppliers[0]?.id, price: 0, cost: 0 });
    setSkuError("");
    setAttemptedSave(false);
    setErrorMsg(null);
    setModal("add");
  };
  const openEdit = (p) => {
    setForm({ ...p });
    setSkuError("");
    setAttemptedSave(false);
    setErrorMsg(null);
    setModal("edit");
  };

  const save = async () => {
    setAttemptedSave(true);
    setErrorMsg(null);
    setSkuError("");
    const nextSku = (form.sku || "").trim();
    const duplicate = products.some((p) => p.sku.toLowerCase() === nextSku.toLowerCase() && (modal === "add" || p.id !== form.id));
    if (duplicate) {
      const msg = "SKU already exists! Please use a unique SKU.";
      setSkuError(msg);
      setErrorMsg(msg);
      notify("error", "Duplicate SKU");
      return;
    }
    if (!form.name?.trim() || !nextSku) {
      setErrorMsg("Please provide product name and SKU.");
      return;
    }
    setIsLoading(true);
    try {
      await sleep(450);
      const payload = { ...form, sku: nextSku, price: Math.max(0, Number(form.price) || 0), cost: Math.max(0, Number(form.cost) || 0) };
      if (modal === "add") dispatch({ type: "SET_PRODUCTS", v: [...products, { ...payload, id: "P" + Date.now() }] });
      else dispatch({ type: "SET_PRODUCTS", v: products.map((p) => (p.id === payload.id ? payload : p)) });
      setModal(null);
      notify("success", "Product saved successfully");
    } catch {
      setErrorMsg("Failed to add product");
      notify("error", "Failed to add product");
    } finally {
      setIsLoading(false);
    }
  };

  const del = (id) => {
    dispatch({ type: "SET_PRODUCTS", v: products.filter((p) => p.id !== id) });
    setDId(null);
    notify("success", "Product deleted");
  };

  const handlePriceChange = (e) => {
    const raw = e.target.value;
    const parsed = Number(raw);
    if (Number.isNaN(parsed)) {
      setForm((f) => ({ ...f, price: 0 }));
      return;
    }
    if (parsed < 0) {
      setPriceAttemptedNegative(true);
      setTimeout(() => setPriceAttemptedNegative(false), 1300);
      setForm((f) => ({ ...f, price: 0 }));
      return;
    }
    setPriceAttemptedNegative(false);
    setForm((f) => ({ ...f, price: parsed }));
  };

  const handleCostChange = (e) => {
    const raw = e.target.value;
    const parsed = Number(raw);
    if (Number.isNaN(parsed)) {
      setForm((f) => ({ ...f, cost: 0 }));
      return;
    }
    if (parsed < 0) {
      setCostAttemptedNegative(true);
      setTimeout(() => setCostAttemptedNegative(false), 1300);
      setForm((f) => ({ ...f, cost: 0 }));
      return;
    }
    setCostAttemptedNegative(false);
    setForm((f) => ({ ...f, cost: parsed }));
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>Products</h1>
          <p style={{ margin: "2px 0 0", color: "#64748b", fontSize: 13 }}>{products.length} products — stock tracked per individual unit</p>
        </div>
        <Btn onClick={openAdd}><Plus size={15} /> Add Product</Btn>
      </div>

      {errorMsg && <div style={{ color: "#ef4444", fontSize: 12, marginBottom: 10 }}>{errorMsg}</div>}

      <Card style={{ overflow: "hidden" }}>
        <div style={{ padding: "13px 18px", borderBottom: "1px solid #f1f5f9" }}>
          <div style={{ position: "relative" }}>
            <Search size={14} style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
            <input value={search} onChange={(e) => setSrch(e.target.value)} placeholder="Search products..." style={{ width: "100%", padding: "9px 14px 9px 33px", borderRadius: 10, border: "1.5px solid #e2e8f0", fontSize: 13, background: "#f8fafc", boxSizing: "border-box", fontFamily: "inherit", outline: "none" }} />
          </div>
        </div>
        <Tbl
          cols={["SKU", "Product", "Category", "Supplier", "In Stock", "Pending", "Price", "Actions"]}
          rows={filtered}
          renderRow={(p, i) => {
            const inS = units.filter((u) => u.productId === p.id && u.status === "IN_STOCK").length;
            const pend = units.filter((u) => u.productId === p.id && u.status === "PENDING").length;
            return (
              <TR key={p.id} i={i}>
                <TD mono color="#6c3bff" bold>{p.sku}</TD>
                <TD bold>{p.name}</TD>
                <TD>{catName(p.categoryId)}</TD>
                <TD>{supName(p.supplierId)}</TD>
                <TD><span style={{ fontWeight: 700, color: "#10b981" }}>{inS}</span></TD>
                <TD><span style={{ fontWeight: 700, color: pend > 0 ? "#f59e0b" : "#94a3b8" }}>{pend}</span></TD>
                <TD>{fmt(p.price)}</TD>
                <TD>
                  <div style={{ display: "flex", gap: 6 }}>
                    <Btn small variant="ghost" onClick={() => setUnitModal(p.id)}><ScanLine size={13} /></Btn>
                    <Btn small variant="ghost" onClick={() => openEdit(p)}><Pencil size={13} /></Btn>
                    <Btn small variant="danger" onClick={() => setDId(p.id)}><Trash2 size={13} /></Btn>
                  </div>
                </TD>
              </TR>
            );
          }}
        />
      </Card>

      {unitModal && (() => {
        const p = products.find((x) => x.id === unitModal);
        const pUnits = units.filter((u) => u.productId === unitModal);
        const whName = (id) => warehouses.find((w) => w.id === id)?.name || "—";
        return (
          <Modal title={`Units — ${p?.name}`} onClose={() => setUnitModal(null)} wide>
            <div style={{ display: "flex", gap: 14, marginBottom: 16 }}>
              {["PENDING", "IN_STOCK"].map((st) => {
                const c = SC[st];
                return (
                  <div key={st} style={{ background: c.bg, border: `1px solid ${c.color}44`, borderRadius: 10, padding: "10px 16px", textAlign: "center" }}>
                    <div style={{ fontSize: 22, fontWeight: 900, color: c.color }}>{pUnits.filter((u) => u.status === st).length}</div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: c.color }}>{c.label}</div>
                  </div>
                );
              })}
              <div style={{ flex: 1, textAlign: "right", display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
                <Btn small variant="ghost" onClick={() => printBarcodeLabels(pUnits, p?.name || "")}><Printer size={13} /> Print All Labels</Btn>
              </div>
            </div>
            <Tbl
              cols={["Unit ID", "Batch", "Status", "Warehouse", "Confirmed"]}
              rows={pUnits}
              renderRow={(u, i) => (
                <TR key={u.unitId} i={i}>
                  <TD mono color="#6c3bff" bold>{u.unitId}</TD>
                  <TD mono color="#8b5cf6">{u.batchId}</TD>
                  <TD><UnitChip status={u.status} /></TD>
                  <TD>{whName(u.warehouseId)}</TD>
                  <TD>{fmtDt(u.confirmedAt)}</TD>
                </TR>
              )}
            />
          </Modal>
        );
      })()}

      {(modal === "add" || modal === "edit") && (
        <Modal title={modal === "add" ? "Add Product" : "Edit Product"} onClose={() => setModal(null)}>
          <Field label="Product Name" required error={attemptedSave && !form.name?.trim() ? "This field is required" : ""}><Inp invalid={attemptedSave && !form.name?.trim()} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></Field>
          <Field label="SKU" required error={skuError || (attemptedSave && !form.sku?.trim() ? "This field is required" : "")}><Inp value={form.sku} invalid={!!skuError || (attemptedSave && !form.sku?.trim())} onChange={(e) => { setSkuError(""); setForm((f) => ({ ...f, sku: e.target.value })); }} /></Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Category"><Sel value={form.categoryId} onChange={(e) => setForm((f) => ({ ...f, categoryId: e.target.value }))}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Sel></Field>
            <Field label="Supplier"><Sel value={form.supplierId} onChange={(e) => setForm((f) => ({ ...f, supplierId: e.target.value }))}>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Sel></Field>
            <Field label="Selling Price" error={priceAttemptedNegative ? "Negative values are not allowed." : ""}><Inp type="number" min="0" step="any" value={form.price} invalid={priceAttemptedNegative} onChange={handlePriceChange} /></Field>
            <Field label="Cost Price" error={costAttemptedNegative ? "Negative values are not allowed." : ""}><Inp type="number" min="0" step="any" value={form.cost} invalid={costAttemptedNegative} onChange={handleCostChange} /></Field>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
            <Btn variant="ghost" onClick={() => setModal(null)}>Cancel</Btn>
            <Btn onClick={save} disabled={isLoading || !form.name?.trim() || !form.sku?.trim()}>{isLoading ? <><Loader2 size={14} /> Saving...</> : <><Check size={14} /> Save</>}</Btn>
          </div>
        </Modal>
      )}

      {dId && (
        <Modal title="Delete Product?" onClose={() => setDId(null)}>
          <p style={{ color: "#64748b", marginTop: 0 }}>This will remove the product. Unit records remain in the tracker.</p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="ghost" onClick={() => setDId(null)}>Cancel</Btn>
            <Btn variant="danger" onClick={() => del(dId)}><Trash2 size={14} /> Delete</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

function AddStockPage({ state, dispatch, goTo, notify }) {
  const { products } = state;
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ productId: "", qty: 1, supplier: "", note: "" });
  const [genBatch, setGenBatch] = useState(null);
  const [printSel, setPrintSel] = useState([]);
  const [qtyError, setQtyError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);

  const selProd = products.find((p) => p.id === form.productId);
  const canGo = !!form.productId && Number(form.qty) >= 1 && Number(form.qty) <= 500;

  const onQtyChange = (e) => {
    let value = Number(e.target.value);
    if (!Number.isFinite(value)) value = 1;
    if (value <= 0) {
      value = 1;
      setQtyError("Quantity must be at least 1");
    } else {
      setQtyError("");
    }
    if (value > 500) value = 500;
    setForm((f) => ({ ...f, qty: value }));
  };

  const generate = async () => {
    setErrorMsg(null);
    if (!canGo) {
      setErrorMsg("Please select a product and enter quantity between 1 and 500.");
      return;
    }
    setIsLoading(true);
    try {
      await sleep(500);
      const batchId = "B" + Date.now().toString().slice(-8);
      const newUnits = makeUnits(selProd.id, selProd.name, selProd.sku, batchId, Number(form.qty));
      const newBatch = { id: batchId, productId: selProd.id, productName: selProd.name, sku: selProd.sku, qty: Number(form.qty), createdAt: new Date().toISOString(), supplier: form.supplier || "—", note: form.note };
      dispatch({ type: "ADD_BATCH", batch: newBatch, units: newUnits });
      setGenBatch({ batch: newBatch, units: newUnits });
      setPrintSel(newUnits.map((u) => u.unitId));
      setStep(2);
      notify("success", "Batch created");
    } catch {
      setErrorMsg("Failed to create batch.");
      notify("error", "Failed to create batch");
    } finally {
      setIsLoading(false);
    }
  };

  if (step === 2 && genBatch) {
    const { batch, units: gu } = genBatch;
    const allSel = printSel.length === gu.length;
    return (
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 22 }}>
          <button onClick={() => { setStep(1); setGenBatch(null); setForm({ productId: "", qty: 1, supplier: "", note: "" }); }} style={{ background: "none", border: "none", cursor: "pointer", color: "#6c3bff", fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", gap: 4 }}>
            Back
          </button>
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 900, color: "#0f172a" }}>Batch {batch.id} Created</h1>
            <p style={{ margin: "2px 0 0", color: "#64748b", fontSize: 13 }}>{gu.length} unique serial barcodes generated — all marked <strong style={{ color: "#f59e0b" }}>PENDING</strong>.</p>
          </div>
        </div>
        <div style={{ display: "flex", gap: 10, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
          <Btn onClick={() => printBarcodeLabels(gu.filter((u) => printSel.includes(u.unitId)), batch.productName)}><Printer size={14} /> Print Selected ({printSel.length})</Btn>
          <Btn variant="ghost" onClick={() => setPrintSel(allSel ? [] : gu.map((u) => u.unitId))}>{allSel ? "Deselect All" : "Select All"}</Btn>
          <Btn variant="amber" onClick={() => goTo("scan")}><ScanLine size={14} /> Go to Warehouse Scan</Btn>
        </div>
        <Card>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(190px,1fr))" }}>
            {gu.map((u, i) => {
              const isSel = printSel.includes(u.unitId);
              return (
                <div key={u.unitId} onClick={() => setPrintSel((s) => (isSel ? s.filter((x) => x !== u.unitId) : [...s, u.unitId]))} style={{ padding: "11px 13px", borderBottom: "1px solid #f8fafc", borderRight: "1px solid #f8fafc", cursor: "pointer", background: isSel ? "#6c3bff06" : "#fff", outline: isSel ? "1.5px solid #6c3bff33" : "none", transition: "all 0.1s" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 5 }}>
                    <span style={{ fontSize: 10, fontWeight: 700, color: "#94a3b8" }}>#{i + 1}</span>
                    <div style={{ width: 15, height: 15, borderRadius: 4, border: `2px solid ${isSel ? "#6c3bff" : "#e2e8f0"}`, background: isSel ? "#6c3bff" : "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}>{isSel && <Check size={9} color="#fff" />}</div>
                  </div>
                  <BarcodeImg code={u.unitId} bW={1.1} h={28} style={{ width: "100%", maxWidth: 170 }} />
                  <div style={{ fontSize: 8, fontFamily: "monospace", color: "#6c3bff", marginTop: 3, fontWeight: 700, wordBreak: "break-all" }}>{u.unitId}</div>
                  <UnitChip status="PENDING" />
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>Add Stock Batch</h1>
        <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 13 }}>Creates individual serial barcodes per unit. Units stay <strong>Pending</strong> until scanned at warehouse.</p>
      </div>
      {errorMsg && <div style={{ color: "#ef4444", fontSize: 12, marginBottom: 10 }}>{errorMsg}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1fr", gap: 18, alignItems: "start" }}>
        <Card style={{ padding: 22 }}>
          <Field label="Product" required>
            <Sel value={form.productId} onChange={(e) => setForm((f) => ({ ...f, productId: e.target.value }))}>
              <option value="">— Select product —</option>
              {products.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
            </Sel>
          </Field>
          <Field label="Number of Units" required error={qtyError}>
            <Inp type="number" min="1" max="500" value={form.qty} onChange={onQtyChange} invalid={!!qtyError} />
            <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 4 }}>Will create {form.qty} unique serial barcodes</div>
          </Field>
          <Field label="Supplier"><Inp value={form.supplier} placeholder="e.g. TechSupply Co." onChange={(e) => setForm((f) => ({ ...f, supplier: e.target.value }))} /></Field>
          <Field label="Notes"><Inp value={form.note} placeholder="e.g. Express shipment" onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} /></Field>
          <Btn onClick={generate} disabled={!canGo || isLoading} full>
            {isLoading ? <><Loader2 size={14} /> Generating...</> : <><ZapIcon size={14} /> Generate {form.qty} Unique Serial Barcodes</>}
          </Btn>
        </Card>
      </div>
    </div>
  );
}

function WarehouseScanPage({ state, dispatch, notify }) {
  const { units, warehouses } = state;
  const [wh, setWH] = useState("");
  const [log, setLog] = useState([]);
  const [sessionCount, setSession] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [flashTone, setFlashTone] = useState(null);
  const pending = units.filter((u) => u.status === "PENDING");

  const triggerFlash = useCallback((tone) => {
    setFlashTone(tone);
    window.setTimeout(() => setFlashTone(null), 220);
  }, []);

  const doScan = useCallback(async (raw) => {
    const code = (raw || "").trim().toUpperCase();
    if (!code || isLoading) return;
    const unit = findUnitByScanCode(units, code);
    let result;
    let ok = false;
    if (!unit) {
      result = { ok: false, msg: `Unit "${code}" not found.`, color: "#ef4444" };
      setErrorMsg(result.msg);
      triggerFlash("error");
    } else if (!wh) {
      result = { ok: false, msg: "Please select a warehouse before scanning", color: "#f59e0b" };
      setErrorMsg(result.msg);
      notify("error", result.msg);
      triggerFlash("error");
    } else if (unit.status === "IN_STOCK") {
      setErrorMsg(`Already in stock at ${warehouses.find((x) => x.id === unit.warehouseId)?.name || unit.warehouseId}.`);
      triggerFlash("error");
      return false;
    } else if (unit.status !== "PENDING") {
      result = { ok: false, msg: `Status is "${unit.status}" — cannot confirm.`, color: "#f59e0b" };
      setErrorMsg(result.msg);
      triggerFlash("error");
    } else {
      try {
        setErrorMsg(null);
        setIsLoading(true);
        await sleep(320);
        dispatch({ type: "CONFIRM_UNIT", unitId: unit.unitId, warehouseId: wh, by: "Ammarah" });
        const w = warehouses.find((x) => x.id === wh);
        result = { ok: true, msg: `Confirmed at ${w?.name}`, color: "#10b981" };
        ok = true;
        setSession((c) => c + 1);
        triggerFlash("success");
        notify("success", "Unit confirmed at warehouse");
      } catch {
        result = { ok: false, msg: "Failed to confirm unit", color: "#ef4444" };
        setErrorMsg(result.msg);
        triggerFlash("error");
      } finally {
        setIsLoading(false);
      }
    }
    setLog((l) => [{ unitId: code, ...result, ts: new Date().toISOString() }, ...l.slice(0, 49)]);
    return ok;
  }, [units, wh, warehouses, dispatch, isLoading, notify, triggerFlash]);

  const scanner = useBarcodeScanner({ onScan: doScan });

  return (
    <div>
      <div style={{ marginBottom: 22 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>Warehouse Scan & Confirm</h1>
        <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 13 }}>Scan a unit's barcode to move from pending to in stock.</p>
      </div>
      {errorMsg && <div style={{ color: "#ef4444", fontSize: 12, marginBottom: 10 }}>{errorMsg}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18, marginBottom: 18 }}>
        <Card style={{ padding: 22 }}>
          <Field label="Destination Warehouse" required>
            <Sel value={wh} onChange={(e) => setWH(e.target.value)}>
              <option value="">— Choose warehouse —</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name} — {w.location}</option>)}
            </Sel>
          </Field>
          <Field label="Scan or Type Unit ID">
            <div style={{ display: "flex", gap: 8, borderRadius: 10, padding: 4, background: flashTone === "success" ? "#dcfce7" : flashTone === "error" ? "#fee2e2" : "transparent", transition: "background 0.2s" }}>
              <Inp
                ref={scanner.inputRef}
                value={scanner.scanInput}
                onChange={(e) => scanner.setScanInput(e.target.value)}
                onBlur={() => scanner.focusInput(40)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") scanner.handleManualSubmit();
                }}
                placeholder="Scan barcode or type Unit ID..."
                style={{ flex: 1 }}
              />
              <Btn onClick={scanner.handleManualSubmit} disabled={!wh || !scanner.scanInput || isLoading}>{isLoading ? <Loader2 size={14} /> : <Check size={14} />}</Btn>
              <Btn variant="ghost" onClick={scanner.openCameraScanner} disabled={!scanner.cameraSupported || isLoading} title={!scanner.cameraSupported ? "Camera not supported" : "Scan with Camera"}><Camera size={14} /> Scan with Camera</Btn>
            </div>
            <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "#64748b" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><input type="checkbox" checked={scanner.beepEnabled} onChange={(e) => scanner.setBeepEnabled(e.target.checked)} /> Beep on success</label>
              {!scanner.cameraSupported && <span style={{ color: "#ef4444" }}>Camera not supported</span>}
            </div>
          </Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginTop: 8 }}>
            {[{ label: "Session", value: sessionCount, color: "#10b981" }, { label: "Pending", value: pending.length, color: "#f59e0b" }, { label: "In Stock", value: units.filter((u) => u.status === "IN_STOCK").length, color: "#6c3bff" }].map((s) => (
              <div key={s.label} style={{ background: s.color + "0d", border: `1px solid ${s.color}22`, borderRadius: 10, padding: "10px 12px", textAlign: "center" }}>
                <div style={{ fontSize: 22, fontWeight: 900, color: s.color }}>{s.value}</div>
                <div style={{ fontSize: 9, fontWeight: 700, color: s.color + "99", textTransform: "uppercase" }}>{s.label}</div>
              </div>
            ))}
          </div>
        </Card>
        <Card>
          <div style={{ padding: "13px 18px", borderBottom: "1px solid #f8fafc", fontWeight: 800, fontSize: 14, color: "#0f172a", display: "flex", alignItems: "center", gap: 8 }}>
            <History size={14} color="#8b5cf6" /> Scan Log
          </div>
          <div style={{ maxHeight: 260, overflowY: "auto" }}>
            {log.length === 0 && <div style={{ padding: "30px 20px", textAlign: "center", color: "#94a3b8", fontSize: 13 }}>Log appears here after scanning...</div>}
            {log.map((l, i) => (
              <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: 10, padding: "8px 16px", borderBottom: "1px solid #f8fafc", background: l.ok ? "#10b98106" : "#ef444406" }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 11, fontFamily: "monospace", color: "#0f172a", fontWeight: 700 }}>{l.unitId}</div>
                  <div style={{ fontSize: 11, color: l.color }}>{l.msg}</div>
                </div>
                <div style={{ fontSize: 10, color: "#94a3b8", whiteSpace: "nowrap" }}>{fmtDt(l.ts).split(",")[1]}</div>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {scanner.cameraOpen && (
        <Modal title="Scan with Camera" onClose={scanner.closeCameraScanner}>
          <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", border: "1px solid #e2e8f0", background: "#000" }}>
            <video ref={scanner.videoRef} style={{ width: "100%", maxHeight: 420, display: "block", objectFit: "cover" }} muted playsInline />
            <div style={{ position: "absolute", inset: "20% 18%", border: "2px solid #22c55e", borderRadius: 14, boxShadow: "0 0 0 9999px #00000055" }} />
          </div>
          <div style={{ marginTop: 10, color: "#64748b", fontSize: 12 }}>{scanner.scanningStatus || "Hold steady over barcode"}</div>
          {scanner.isCameraStarting && <div style={{ marginTop: 8, color: "#64748b", fontSize: 12 }}>Starting camera...</div>}
          {scanner.cameraError && <div style={{ marginTop: 8, color: "#ef4444", fontSize: 12 }}>{scanner.cameraError}</div>}
          <div style={{ marginTop: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Btn variant="ghost" onClick={scanner.toggleTorch} disabled={!scanner.torchSupported}>{scanner.torchOn ? "Torch Off" : "Torch On"}</Btn>
            <Btn variant="ghost" onClick={scanner.closeCameraScanner}>Close</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

function UnitTrackerPage({ state }) {
  const { units, products, warehouses } = state;
  const [search, setSrch] = useState("");
  const [stFilter, setStF] = useState("ALL");
  const [prodFilter, setPF] = useState("ALL");
  const [selUnit, setSelUnit] = useState(null);
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || "—";
  const filtered = units.filter((u) => {
    const ms = stFilter === "ALL" || u.status === stFilter;
    const mp = prodFilter === "ALL" || u.productId === prodFilter;
    const mq = !search || u.unitId.toLowerCase().includes(search.toLowerCase()) || u.productName.toLowerCase().includes(search.toLowerCase()) || u.batchId.toLowerCase().includes(search.toLowerCase());
    return ms && mp && mq;
  });
  return (
    <div>
      <h1 style={{ margin: "0 0 20px", fontSize: 24, fontWeight: 900 }}>Unit Tracker</h1>
      <Card style={{ padding: 14, marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Inp value={search} onChange={(e) => setSrch(e.target.value)} placeholder="Search by Unit ID, product or batch" style={{ minWidth: 240, flex: 1 }} />
          <Sel value={stFilter} onChange={(e) => setStF(e.target.value)} style={{ width: "auto" }}>
            <option value="ALL">All Status</option>
            <option value="PENDING">Pending</option>
            <option value="IN_STOCK">In Stock</option>
            <option value="SOLD">Sold</option>
            <option value="RETURN_PENDING">Return Pending</option>
            <option value="DAMAGED">Damaged</option>
          </Sel>
          <Sel value={prodFilter} onChange={(e) => setPF(e.target.value)} style={{ width: "auto" }}>
            <option value="ALL">All Products</option>
            {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Sel>
          <span style={{ marginLeft: "auto", fontSize: 11, color: "#94a3b8" }}>{filtered.length} units</span>
        </div>
      </Card>
      <Card style={{ overflow: "hidden" }}>
        <Tbl
          cols={["Unit ID", "Product", "Batch", "Status", "Warehouse", "Created", "Confirmed", "", ""]}
          rows={filtered}
          renderRow={(u, i) => (
            <TR key={u.unitId} i={i}>
              <TD mono color="#6c3bff" bold>{u.unitId}</TD>
              <TD bold>{u.productName}</TD>
              <TD mono color="#8b5cf6">{u.batchId}</TD>
              <TD><UnitChip status={u.status} /></TD>
              <TD>{whName(u.warehouseId)}</TD>
              <TD>{fmtD(u.createdAt)}</TD>
              <TD>{fmtD(u.confirmedAt)}</TD>
              <TD><Btn small variant="ghost" onClick={() => setSelUnit(u)}><Eye size={12} /> View</Btn></TD>
              <TD><Btn small variant="ghost" onClick={() => printBarcodeLabels([u], u.productName)}><Printer size={12} /> Print</Btn></TD>
            </TR>
          )}
        />
      </Card>

      {selUnit && (
        <Modal title={`Unit ${selUnit.unitId}`} onClose={() => setSelUnit(null)}>
          <div style={{ marginBottom: 10, fontSize: 13, color: "#475569" }}>
            <div><strong>Product:</strong> {selUnit.productName}</div>
            <div><strong>Batch:</strong> {selUnit.batchId}</div>
            <div><strong>Status:</strong> {selUnit.status}</div>
            <div><strong>Warehouse:</strong> {whName(selUnit.warehouseId)}</div>
          </div>
          <BarcodeImg code={selUnit.unitId} bW={1.4} h={40} style={{ maxWidth: 260 }} />
          <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
            <Btn onClick={() => printBarcodeLabels([selUnit], selUnit.productName)}><Printer size={13} /> Print Label</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

function BatchesPage({ state, dispatch, notify }) {
  const { batches, units, warehouses } = state;
  const [selBatch, setSelBatch] = useState(null);
  const [menuBatchId, setMenuBatchId] = useState(null);
  const [editBatch, setEditBatch] = useState(null);
  const [deleteBatch, setDeleteBatch] = useState(null);
  const sorted = [...batches].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  const whName = (id) => warehouses.find((w) => w.id === id)?.name || "—";

  const saveBatchMeta = () => {
    dispatch({ type: "UPDATE_BATCH", batchId: editBatch.id, supplier: editBatch.supplier || "—", note: editBatch.note || "" });
    setEditBatch(null);
    notify("success", "Batch updated");
  };

  const confirmDeleteBatch = () => {
    dispatch({ type: "DELETE_BATCH", batchId: deleteBatch.id });
    notify("success", "Batch deleted");
    setDeleteBatch(null);
    if (selBatch?.id === deleteBatch.id) setSelBatch(null);
  };

  return (
    <div>
      <div style={{ marginBottom: 20 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>Batch Manager</h1>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(310px,1fr))", gap: 14 }}>
        {sorted.map((b) => {
          const bUnits = units.filter((u) => u.batchId === b.id);
          const conf = bUnits.filter((u) => u.status === "IN_STOCK").length;
          const pend = bUnits.filter((u) => u.status === "PENDING").length;
          const pct = b.qty > 0 ? Math.round((conf / b.qty) * 100) : 0;
          const done = pend === 0 && conf > 0;
          return (
            <Card key={b.id} style={{ padding: 18, border: done ? "1.5px solid #10b98144" : "1px solid #f1f5f9", position: "relative" }}>
              <div style={{ position: "absolute", top: 10, right: 10 }}>
                <button onClick={() => setMenuBatchId((m) => (m === b.id ? null : b.id))} style={{ background: "transparent", border: "1px solid #e2e8f0", borderRadius: 8, cursor: "pointer", padding: 6 }}>
                  <MoreHorizontal size={14} />
                </button>
                {menuBatchId === b.id && (
                  <div style={{ position: "absolute", right: 0, top: 34, background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, boxShadow: "0 8px 20px #0000001f", overflow: "hidden", zIndex: 5 }}>
                    <button onClick={() => { setEditBatch({ ...b }); setMenuBatchId(null); }} style={{ display: "block", width: "100%", background: "#fff", border: "none", padding: "9px 12px", textAlign: "left", cursor: "pointer", fontSize: 12 }}>Edit Batch</button>
                    <button onClick={() => { setDeleteBatch(b); setMenuBatchId(null); }} style={{ display: "block", width: "100%", background: "#fff", border: "none", padding: "9px 12px", textAlign: "left", cursor: "pointer", color: "#ef4444", fontSize: 12 }}>Delete Batch</button>
                  </div>
                )}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                <div>
                  <div style={{ fontFamily: "monospace", color: "#6c3bff", fontWeight: 900, fontSize: 13 }}>{b.id}</div>
                  <div style={{ fontSize: 14, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{b.productName}</div>
                  <div style={{ fontSize: 11, fontFamily: "monospace", color: "#8b5cf6" }}>{b.sku}</div>
                </div>
                {done ? <span style={{ background: "#d1fae5", color: "#059669", fontSize: 11, fontWeight: 800, padding: "3px 9px", borderRadius: 20 }}>Done</span> : <span style={{ background: "#fef3c7", color: "#d97706", fontSize: 11, fontWeight: 800, padding: "3px 9px", borderRadius: 20 }}>{pend} left</span>}
              </div>
              <div style={{ marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, marginBottom: 3 }}><span style={{ color: "#64748b" }}>Confirmation progress</span><span style={{ fontWeight: 700, color: pct === 100 ? "#10b981" : "#f59e0b" }}>{pct}%</span></div>
                <div style={{ height: 7, background: "#f1f5f9", borderRadius: 99, overflow: "hidden" }}><div style={{ height: 7, width: `${pct}%`, background: "linear-gradient(90deg,#10b981,#34d399)", transition: "width 0.5s" }} /></div>
              </div>
              <div style={{ fontSize: 11, color: "#64748b", borderTop: "1px solid #f8fafc", paddingTop: 9, marginBottom: 10 }}>
                <div>Supplier: <strong>{b.supplier}</strong></div>
                <div>Created: {fmtDt(b.createdAt)}</div>
                {b.note && <div>Note: {b.note}</div>}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <Btn small variant="ghost" onClick={() => setSelBatch(b)}><Eye size={12} /> View</Btn>
                <Btn small variant="ghost" onClick={() => printBarcodeLabels(bUnits, b.productName)}><Printer size={12} /> Print All</Btn>
              </div>
            </Card>
          );
        })}
      </div>

      {selBatch && (() => {
        const bUnits = units.filter((u) => u.batchId === selBatch.id);
        return (
          <Modal title={`Batch ${selBatch.id} — ${selBatch.productName}`} onClose={() => setSelBatch(null)} wide>
            <Tbl
              cols={["#", "Unit ID", "Status", "Warehouse", "Confirmed", "By", "Print"]}
              rows={bUnits}
              renderRow={(u, i) => (
                <TR key={u.unitId} i={i}>
                  <TD>{i + 1}</TD>
                  <TD mono color="#6c3bff" bold>{u.unitId}</TD>
                  <TD><UnitChip status={u.status} /></TD>
                  <TD>{whName(u.warehouseId)}</TD>
                  <TD>{fmtDt(u.confirmedAt)}</TD>
                  <TD>{u.confirmedBy || "—"}</TD>
                  <TD><Btn small variant="ghost" onClick={() => printBarcodeLabels([u], selBatch.productName)}><Printer size={12} /> Print Label</Btn></TD>
                </TR>
              )}
            />
          </Modal>
        );
      })()}

      {editBatch && (
        <Modal title={`Edit Batch ${editBatch.id}`} onClose={() => setEditBatch(null)}>
          <Field label="Supplier" required>
            <Inp value={editBatch.supplier || ""} onChange={(e) => setEditBatch((b) => ({ ...b, supplier: e.target.value }))} />
          </Field>
          <Field label="Note">
            <Inp value={editBatch.note || ""} onChange={(e) => setEditBatch((b) => ({ ...b, note: e.target.value }))} />
          </Field>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="ghost" onClick={() => setEditBatch(null)}>Cancel</Btn>
            <Btn onClick={saveBatchMeta}><Check size={12} /> Save Batch</Btn>
          </div>
        </Modal>
      )}

      {deleteBatch && (
        <Modal title="Delete Batch?" onClose={() => setDeleteBatch(null)}>
          <p style={{ color: "#475569", marginTop: 0 }}>Are you sure? This will delete the batch and all its units.</p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <Btn variant="ghost" onClick={() => setDeleteBatch(null)}>Cancel</Btn>
            <Btn variant="danger" onClick={confirmDeleteBatch}><Trash2 size={12} /> Delete</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CategoriesPage({ state, dispatch }) {
  const { categories, products } = state;
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ name: "", description: "", color: "#6c3bff" });
  const [eId, setEId] = useState(null);
  const [attempted, setAttempted] = useState(false);
  const open = (c) => {
    if (c) {
      setForm({ ...c });
      setEId(c.id);
    } else {
      setForm({ name: "", description: "", color: "#6c3bff" });
      setEId(null);
    }
    setAttempted(false);
    setModal(true);
  };
  const nameInvalid = !form.name?.trim();
  const save = () => {
    setAttempted(true);
    if (nameInvalid) return;
    if (eId) dispatch({ type: "SET_CATEGORIES", v: categories.map((c) => (c.id === eId ? { ...form, id: eId } : c)) });
    else dispatch({ type: "SET_CATEGORIES", v: [...categories, { ...form, id: "C" + Date.now() }] });
    setModal(false);
  };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>Categories</h1>
        <Btn onClick={() => open(null)}><Plus size={14} /> Add Category</Btn>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(250px,1fr))", gap: 14 }}>
        {categories.map((c) => {
          const cnt = products.filter((p) => p.categoryId === c.id).length;
          return (
            <div key={c.id} style={{ background: "#fff", borderRadius: 16, padding: 20, border: `1.5px solid ${c.color}33`, boxShadow: "0 1px 8px #0000000a" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div style={{ width: 42, height: 42, borderRadius: 12, background: c.color + "22", display: "flex", alignItems: "center", justifyContent: "center" }}><Tag size={20} color={c.color} /></div>
                <div style={{ display: "flex", gap: 6 }}><Btn small variant="ghost" onClick={() => open(c)}><Pencil size={12} /></Btn></div>
              </div>
              <div style={{ marginTop: 12, fontSize: 16, fontWeight: 800, color: "#0f172a" }}>{c.name}</div>
              <div style={{ fontSize: 13, color: "#64748b", marginTop: 2 }}>{c.description}</div>
              <div style={{ marginTop: 10, fontSize: 12, color: c.color, fontWeight: 700 }}>{cnt} product{cnt !== 1 ? "s" : ""}</div>
            </div>
          );
        })}
      </div>
      {modal && (
        <Modal title={eId ? "Edit Category" : "Add Category"} onClose={() => setModal(false)}>
          <Field label="Name" required error={attempted && nameInvalid ? "This field is required" : ""}><Inp value={form.name} invalid={attempted && nameInvalid} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></Field>
          <Field label="Description"><Inp value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} /></Field>
          <Field label="Color"><div style={{ display: "flex", gap: 10, alignItems: "center" }}><input type="color" value={form.color} onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))} style={{ width: 42, height: 42, borderRadius: 8, border: "1.5px solid #e2e8f0", cursor: "pointer" }} /><Inp value={form.color} onChange={(e) => setForm((f) => ({ ...f, color: e.target.value }))} style={{ flex: 1 }} /></div></Field>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}><Btn variant="ghost" onClick={() => setModal(false)}>Cancel</Btn><Btn onClick={save} disabled={nameInvalid}><Check size={13} /> Save</Btn></div>
        </Modal>
      )}
    </div>
  );
}

function WarehousesPage({ state, dispatch }) {
  const { warehouses, units } = state;
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({});
  const [eId, setEId] = useState(null);
  const [attempted, setAttempted] = useState(false);
  const open = (w) => {
    if (w) {
      setForm({ ...w });
      setEId(w.id);
    } else {
      setForm({ name: "", location: "", capacity: 1000, used: 0 });
      setEId(null);
    }
    setAttempted(false);
    setModal(true);
  };
  const req = {
    name: !form.name?.trim(),
    location: !form.location?.trim(),
    capacity: form.capacity === "" || form.capacity === null || Number.isNaN(Number(form.capacity)),
  };
  const invalid = req.name || req.location || req.capacity;
  const save = () => {
    setAttempted(true);
    if (invalid) return;
    if (eId) dispatch({ type: "SET_WAREHOUSES", v: warehouses.map((w) => (w.id === eId ? { ...form, id: eId } : w)) });
    else dispatch({ type: "SET_WAREHOUSES", v: [...warehouses, { ...form, id: "W" + Date.now() }] });
    setModal(false);
  };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>Warehouses</h1>
        <Btn onClick={() => open(null)}><Plus size={14} /> Add Warehouse</Btn>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))", gap: 14 }}>
        {warehouses.map((w) => {
          const cnt = units.filter((u) => u.warehouseId === w.id && u.status === "IN_STOCK").length;
          const pct = Math.round((w.used / w.capacity) * 100);
          return (
            <div key={w.id} style={{ background: "#fff", borderRadius: 16, padding: 20, border: "1px solid #f1f5f9", boxShadow: "0 1px 8px #0000000a" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <div style={{ width: 42, height: 42, borderRadius: 12, background: "#0ea5e910", display: "flex", alignItems: "center", justifyContent: "center" }}><Warehouse size={20} color="#0ea5e9" /></div>
                <div style={{ display: "flex", gap: 6 }}><Btn small variant="ghost" onClick={() => open(w)}><Pencil size={12} /></Btn></div>
              </div>
              <div style={{ marginTop: 12, fontSize: 16, fontWeight: 800, color: "#0f172a" }}>{w.name}</div>
              <div style={{ fontSize: 13, color: "#64748b" }}>{w.location}</div>
              <div style={{ marginTop: 6, fontSize: 12, color: "#10b981" }}>{cnt} confirmed units</div>
            </div>
          );
        })}
      </div>
      {modal && (
        <Modal title={eId ? "Edit Warehouse" : "Add Warehouse"} onClose={() => setModal(false)}>
          <Field label="Name" required error={attempted && req.name ? "This field is required" : ""}><Inp value={form.name} invalid={attempted && req.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></Field>
          <Field label="Location" required error={attempted && req.location ? "This field is required" : ""}><Inp value={form.location} invalid={attempted && req.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} /></Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Capacity" required error={attempted && req.capacity ? "This field is required" : ""}><Inp type="number" value={form.capacity} invalid={attempted && req.capacity} onChange={(e) => setForm((f) => ({ ...f, capacity: Number(e.target.value) }))} /></Field>
            <Field label="Used"><Inp type="number" value={form.used} onChange={(e) => setForm((f) => ({ ...f, used: Number(e.target.value) }))} /></Field>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}><Btn variant="ghost" onClick={() => setModal(false)}>Cancel</Btn><Btn onClick={save} disabled={invalid}><Check size={13} /> Save</Btn></div>
        </Modal>
      )}
    </div>
  );
}

function SuppliersPage({ state, dispatch }) {
  const { suppliers, categories } = state;
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({});
  const [eId, setEId] = useState(null);
  const [attempted, setAttempted] = useState(false);
  const open = (s) => {
    if (s) {
      setForm({ ...s });
      setEId(s.id);
    } else {
      setForm({ name: "", email: "", phone: "", category: categories[0]?.name || "", status: "Active" });
      setEId(null);
    }
    setAttempted(false);
    setModal(true);
  };
  const req = {
    name: !form.name?.trim(),
    email: !form.email?.trim(),
    phone: !form.phone?.trim(),
    category: !form.category?.trim(),
    status: !form.status?.trim(),
  };
  const invalid = Object.values(req).some(Boolean);
  const save = () => {
    setAttempted(true);
    if (invalid) return;
    if (eId) dispatch({ type: "SET_SUPPLIERS", v: suppliers.map((s) => (s.id === eId ? { ...form, id: eId } : s)) });
    else dispatch({ type: "SET_SUPPLIERS", v: [...suppliers, { ...form, id: "S" + Date.now() }] });
    setModal(false);
  };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>Suppliers</h1>
        <Btn onClick={() => open(null)}><Plus size={14} /> Add Supplier</Btn>
      </div>
      <Card style={{ overflow: "hidden" }}>
        <Tbl
          cols={["Supplier", "Email", "Phone", "Category", "Status", "Actions"]}
          rows={suppliers}
          renderRow={(s, i) => (
            <TR key={s.id} i={i}>
              <TD bold>{s.name}</TD>
              <TD>{s.email}</TD>
              <TD>{s.phone}</TD>
              <TD>{s.category}</TD>
              <TD><Badge label={s.status} color={s.status === "Active" ? "#10b981" : "#ef4444"} /></TD>
              <TD><Btn small variant="ghost" onClick={() => open(s)}><Pencil size={12} /></Btn></TD>
            </TR>
          )}
        />
      </Card>
      {modal && (
        <Modal title={eId ? "Edit Supplier" : "Add Supplier"} onClose={() => setModal(false)}>
          <Field label="Name" required error={attempted && req.name ? "This field is required" : ""}><Inp value={form.name} invalid={attempted && req.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></Field>
          <Field label="Email" required error={attempted && req.email ? "This field is required" : ""}><Inp type="email" value={form.email} invalid={attempted && req.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} /></Field>
          <Field label="Phone" required error={attempted && req.phone ? "This field is required" : ""}><Inp value={form.phone} invalid={attempted && req.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} /></Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Category" required error={attempted && req.category ? "This field is required" : ""}><Sel value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>{categories.map((c) => <option key={c.id}>{c.name}</option>)}</Sel></Field>
            <Field label="Status" required error={attempted && req.status ? "This field is required" : ""}><Sel value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}><option>Active</option><option>Inactive</option></Sel></Field>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}><Btn variant="ghost" onClick={() => setModal(false)}>Cancel</Btn><Btn onClick={save} disabled={invalid}><Check size={13} /> Save</Btn></div>
        </Modal>
      )}
    </div>
  );
}

function UsersPage({ state, dispatch }) {
  const { users } = state;
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({});
  const [eId, setEId] = useState(null);
  const [attempted, setAttempted] = useState(false);
  const open = (u) => {
    if (u) {
      setForm({ ...u });
      setEId(u.id);
    } else {
      setForm({ name: "", email: "", role: "Staff", status: "Active", joined: new Date().toISOString().slice(0, 10) });
      setEId(null);
    }
    setAttempted(false);
    setModal(true);
  };
  const req = { name: !form.name?.trim(), email: !form.email?.trim(), role: !form.role?.trim(), status: !form.status?.trim() };
  const invalid = Object.values(req).some(Boolean);
  const save = () => {
    setAttempted(true);
    if (invalid) return;
    if (eId) dispatch({ type: "SET_USERS", v: users.map((u) => (u.id === eId ? { ...form, id: eId } : u)) });
    else dispatch({ type: "SET_USERS", v: [...users, { ...form, id: "U" + Date.now() }] });
    setModal(false);
  };
  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>Users</h1>
        <Btn onClick={() => open(null)}><Plus size={14} /> Add User</Btn>
      </div>
      <Card style={{ overflow: "hidden" }}>
        <Tbl
          cols={["Name", "Email", "Role", "Status", "Joined", "Actions"]}
          rows={users}
          renderRow={(u, i) => (
            <TR key={u.id} i={i}>
              <TD bold>{u.name}</TD>
              <TD>{u.email}</TD>
              <TD><Badge label={u.role} color={ROLE_C[u.role] || "#64748b"} /></TD>
              <TD><Badge label={u.status} color={u.status === "Active" ? "#10b981" : "#ef4444"} /></TD>
              <TD>{u.joined}</TD>
              <TD><Btn small variant="ghost" onClick={() => open(u)}><Pencil size={12} /></Btn></TD>
            </TR>
          )}
        />
      </Card>
      {modal && (
        <Modal title={eId ? "Edit User" : "Add User"} onClose={() => setModal(false)}>
          <Field label="Full Name" required error={attempted && req.name ? "This field is required" : ""}><Inp value={form.name} invalid={attempted && req.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></Field>
          <Field label="Email" required error={attempted && req.email ? "This field is required" : ""}><Inp type="email" value={form.email} invalid={attempted && req.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} /></Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Field label="Role" required error={attempted && req.role ? "This field is required" : ""}><Sel value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}><option>Admin</option><option>Manager</option><option>Staff</option></Sel></Field>
            <Field label="Status" required error={attempted && req.status ? "This field is required" : ""}><Sel value={form.status} onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}><option>Active</option><option>Inactive</option></Sel></Field>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}><Btn variant="ghost" onClick={() => setModal(false)}>Cancel</Btn><Btn onClick={save} disabled={invalid}><Check size={13} /> Save</Btn></div>
        </Modal>
      )}
    </div>
  );
}

function LabelDesignerPage({ notify }) {
  const [settings, setSettings] = useState(() => readLabelSettings());
  const template = LABEL_TEMPLATES[settings.templateId] || LABEL_TEMPLATES.standard;
  const sample = {
    unitId: "EL-001-B240501-0001",
    productName: "Samsung Galaxy Tab",
    sku: "EL-001",
    batchId: "B240501",
    supplier: "TechSupply Co.",
    price: 450000,
    status: "IN_STOCK",
  };

  const setTemplate = (templateId) => setSettings((prev) => ({ ...prev, templateId }));
  const toggleField = (field) => setSettings((prev) => ({ ...prev, show: { ...prev.show, [field]: !prev.show[field] } }));

  const saveDefault = () => {
    saveLabelSettings(settings);
    notify("success", "Label template saved as default");
  };

  const printSample = () => {
    printBarcodeLabels([sample], sample.productName, settings.templateId, settings);
  };

  const show = settings.show || {};
  const isQrTemplate = template.fields?.includes("qrCode");
  const previewWidth = template.id === "detailed" ? 300 : template.id === "standard" ? 240 : template.id === "qrcode_3x2" ? 300 : 200;
  const previewLabel = (
    <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, background: "#fff", width: previewWidth }}>
      {isQrTemplate
        ? <QRCodeCanvas value={sample.barcode || sample.unitId} size={120} includeMargin level="M" />
        : <BarcodeImg code={sample.barcode || sample.unitId} bW={1.35} h={36} />}
      {show.productName && <div style={{ fontSize: settings.fontSize, fontWeight: 800, marginTop: 4 }}>{sample.productName}</div>}
      {show.sku && <div style={{ fontSize: settings.fontSize - 1, color: "#64748b" }}>SKU: {sample.sku}</div>}
      {show.batchId && <div style={{ fontSize: settings.fontSize - 1, color: "#64748b" }}>Batch: {sample.batchId}</div>}
      {show.supplier && <div style={{ fontSize: settings.fontSize - 1, color: "#64748b" }}>Supplier: {sample.supplier}</div>}
      {show.price && <div style={{ fontSize: settings.fontSize - 1, color: "#64748b" }}>Price: {fmt(sample.price)}</div>}
      {show.unitId && <div style={{ fontFamily: "monospace", fontSize: settings.fontSize - 1, color: "#334155", fontWeight: 700 }}>{sample.unitId}</div>}
      {show.status && <UnitChip status={sample.status} />}
    </div>
  );

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>Label Designer</h1>
        <p style={{ margin: "3px 0 0", color: "#64748b", fontSize: 13 }}>Choose a barcode label template for unit and batch printing.</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.05fr 1fr", gap: 16 }}>
        <Card style={{ padding: 18 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>Template Selection</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 14 }}>
            {Object.values(LABEL_TEMPLATES).map((tpl) => (
              <button
                key={tpl.id}
                onClick={() => setTemplate(tpl.id)}
                style={{ border: settings.templateId === tpl.id ? "1.5px solid #6c3bff" : "1px solid #e2e8f0", borderRadius: 10, background: settings.templateId === tpl.id ? "#f5f3ff" : "#fff", textAlign: "left", padding: "10px 12px", cursor: "pointer" }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>{tpl.name}</div>
                <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>{tpl.size}</div>
              </button>
            ))}
          </div>

          <div style={{ fontWeight: 800, marginBottom: 8 }}>Customization</div>
          <Field label="Font Size">
            <Inp type="range" min="9" max="16" value={settings.fontSize} onChange={(e) => setSettings((prev) => ({ ...prev, fontSize: Number(e.target.value) }))} />
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>{settings.fontSize}px</div>
          </Field>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            {[
              ["productName", "Product Name"],
              ["sku", "SKU"],
              ["batchId", "Batch ID"],
              ["supplier", "Supplier"],
              ["price", "Price"],
              ["status", "Status"],
            ].map(([key, label]) => (
              <label key={key} style={{ fontSize: 12, color: "#475569", display: "flex", gap: 8, alignItems: "center" }}>
                <input type="checkbox" checked={!!show[key]} onChange={() => toggleField(key)} />
                {label}
              </label>
            ))}
          </div>
        </Card>

        <Card style={{ padding: 18 }}>
          <div style={{ fontWeight: 800, marginBottom: 10 }}>Live Preview</div>
          {template.id === "bulk" || template.id === "qrcode_bulk" ? (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 6 }}>{Array.from({ length: 8 }).map((_, i) => <div key={i} style={{ transform: "scale(0.6)", transformOrigin: "top left", width: 200 }}>{previewLabel}</div>)}</div>
          ) : (
            previewLabel
          )}
        </Card>
      </div>

      <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
        <Btn onClick={saveDefault}><Check size={14} /> Save as Default</Btn>
        <Btn variant="ghost" onClick={printSample}><Printer size={14} /> Print Sample</Btn>
      </div>
    </div>
  );
}

function SalesPage({ state, dispatch, notify, forcedTab, onForcedTabApplied }) {
  const { products, units, sales = [] } = state;
  const [tab, setTab] = useState("new");
  const [customer, setCustomer] = useState({ customerName: "", phone: "", address: "", orderSource: "Walk-in" });
  const [search, setSearch] = useState("");
  const [selectedProductId, setSelectedProductId] = useState("");
  const [cart, setCart] = useState([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [saleAttempted, setSaleAttempted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [historySearch, setHistorySearch] = useState("");
  const [historyStatus, setHistoryStatus] = useState("ALL");
  const [returnSearch, setReturnSearch] = useState("");
  const [bulkUnits, setBulkUnits] = useState([]);
  const [isReturnProcessing, setIsReturnProcessing] = useState(false);
  const inStockCount = (productId) => units.filter((u) => u.productId === productId && u.status === "IN_STOCK").length;
  const filteredProducts = products.filter((p) => p.name.toLowerCase().includes(search.toLowerCase()) || p.sku.toLowerCase().includes(search.toLowerCase()));
  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const availableUnits = units.filter((u) => u.productId === selectedProductId && u.status === "IN_STOCK");

  const handleScanUnit = useCallback(
    (rawUnitId) => {
      const normalized = (rawUnitId || "").trim().toUpperCase();
      if (!normalized) return false;
      const unit = findUnitByScanCode(units, normalized);
      if (!unit) {
        setErrorMsg("Unit not found");
        notify("error", "Unit not found");
        return false;
      }
      if (unit.status !== "IN_STOCK") {
        const msg = `Unit is not available for sale (status: ${unit.status})`;
        setErrorMsg(msg);
        notify("error", msg);
        return false;
      }
      if (cart.some((item) => item.unitId === unit.unitId)) {
        setErrorMsg("Unit already in cart");
        notify("error", "Unit already in cart");
        return false;
      }
      const product = products.find((p) => p.id === unit.productId);
      setCart((prev) => {
        if (prev.some((item) => item.unitId === unit.unitId)) return prev;
        return [...prev, { unitId: unit.unitId, productId: unit.productId, productName: unit.productName, price: product?.price || 0 }];
      });
      setErrorMsg("");
      setSelectedProductId(unit.productId);
      notify("success", `Unit added: ${unit.unitId}`);
      return true;
    },
    [units, cart, products, notify],
  );
  const scanner = useBarcodeScanner({ onScan: handleScanUnit });

  useEffect(() => {
    if (!forcedTab) return;
    setTab(forcedTab);
    onForcedTabApplied?.();
  }, [forcedTab, onForcedTabApplied]);

  useEffect(() => {
    if (tab === "new") scanner.focusInput(50);
  }, [tab, scanner.focusInput]);

  const addOrRemoveUnit = (unit) => {
    const exists = cart.some((c) => c.unitId === unit.unitId);
    if (exists) {
      setCart((prev) => prev.filter((c) => c.unitId !== unit.unitId));
      scanner.focusInput(20);
      return;
    }
    handleScanUnit(unit.unitId);
    scanner.focusInput(20);
  };

  const confirmSale = async () => {
    setSaleAttempted(true);
    setErrorMsg("");
    if (!customer.customerName.trim() || !customer.phone.trim() || !customer.address.trim()) {
      setErrorMsg("Customer name, phone and address are required.");
      return;
    }
    if (cart.length === 0) {
      setErrorMsg("Cart must not be empty before confirming sale.");
      return;
    }
    const allStillInStock = cart.every((item) => units.find((u) => u.unitId === item.unitId)?.status === "IN_STOCK");
    if (!allStillInStock) {
      setErrorMsg("One or more selected units are no longer available.");
      notify("error", "Unable to confirm sale");
      return;
    }
    const ts = new Date().toISOString();
    const saleId = `SALE-${Date.now().toString().slice(-6)}`;
    const sale = {
      id: saleId,
      customerName: customer.customerName.trim(),
      phone: customer.phone.trim(),
      address: customer.address.trim(),
      orderSource: customer.orderSource,
      saleDate: ts,
      status: "Pending Delivery",
      totalAmount: cart.reduce((sum, row) => sum + row.price, 0),
      unitIds: cart.map((c) => c.unitId),
      returnInitiatedAt: null,
      returnConfirmedAt: null,
      history: [{ event: "CREATED", ts, note: `Sale created for ${customer.customerName.trim()}` }],
    };
    setIsSaving(true);
    await sleep(350);
    dispatch({ type: "ADD_SALE", sale });
    setIsSaving(false);
    setCart([]);
    scanner.setScanInput("");
    setSelectedProductId("");
    setCustomer({ customerName: "", phone: "", address: "", orderSource: "Walk-in" });
    notify("success", "Sale confirmed successfully");
    scanner.focusInput(40);
  };

  const updateSaleStatus = (sale, nextStatus) => {
    if (sale.status === "Cancelled" && nextStatus !== "Cancelled") {
      const canRevert = (sale.unitIds || []).every((id) => units.find((u) => u.unitId === id)?.status === "RETURN_PENDING");
      if (!canRevert) {
        notify("error", "Cannot change cancelled order after return processing has started");
        return;
      }
    }
    dispatch({ type: "UPDATE_SALE_STATUS", saleId: sale.id, status: nextStatus });
    if (nextStatus === "Cancelled") {
      notify("success", "Sale cancelled and units moved to return pending");
    } else if (sale.status === "Cancelled" && nextStatus !== "Cancelled") {
      notify("success", "Cancellation reverted successfully");
    } else {
      notify("success", `Sale moved to ${nextStatus}`);
    }
  };

  const pendingReturns = units
    .filter((u) => u.status === "RETURN_PENDING")
    .map((u) => {
      const sale = sales.find((s) => (s.unitIds || []).includes(u.unitId));
      return {
        ...u,
        saleId: sale?.id || "—",
        customerName: sale?.customerName || "—",
        returnInitiatedAt: sale?.returnInitiatedAt || sale?.saleDate || null,
      };
    });

  const filteredReturns = pendingReturns.filter((r) => {
    if (!returnSearch.trim()) return true;
    const q = returnSearch.toLowerCase();
    return r.unitId.toLowerCase().includes(q) || r.productName.toLowerCase().includes(q) || r.customerName.toLowerCase().includes(q);
  });

  const filteredHistory = [...sales]
    .sort((a, b) => new Date(b.saleDate) - new Date(a.saleDate))
    .filter((sale) => {
      const statusOk = historyStatus === "ALL" || sale.status === historyStatus;
      const q = historySearch.trim().toLowerCase();
      const searchOk = !q
        || sale.id.toLowerCase().includes(q)
        || sale.customerName.toLowerCase().includes(q)
        || sale.phone.toLowerCase().includes(q)
        || (sale.unitIds || []).some((id) => id.toLowerCase().includes(q));
      return statusOk && searchOk;
    });

  const processReturns = async (unitIds, outcome) => {
    if (unitIds.length === 0) return;
    setIsReturnProcessing(true);
    await sleep(300);
    dispatch({ type: "CONFIRM_RETURN_UNITS", unitIds, outcome });
    setBulkUnits((prev) => prev.filter((id) => !unitIds.includes(id)));
    setIsReturnProcessing(false);
    notify("success", outcome === "RESTOCK" ? "Units restocked" : "Units marked damaged");
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 900, color: "#0f172a" }}>POS / Sales</h1>
        <div style={{ display: "flex", gap: 8 }}>
          <Btn variant={tab === "new" ? "primary" : "ghost"} onClick={() => setTab("new")} small>New Sale</Btn>
          <Btn variant={tab === "history" ? "primary" : "ghost"} onClick={() => setTab("history")} small>Order History</Btn>
          <Btn variant={tab === "returns" ? "primary" : "ghost"} onClick={() => setTab("returns")} small>Return Confirmation</Btn>
        </div>
      </div>

      {tab === "new" && (
        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr", gap: 16, alignItems: "start" }}>
          <Card style={{ padding: 18 }}>
            <Field label="Customer Name" required>
              <Inp invalid={saleAttempted && !customer.customerName.trim()} value={customer.customerName} onChange={(e) => setCustomer((c) => ({ ...c, customerName: e.target.value }))} />
              {saleAttempted && !customer.customerName.trim() && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 4 }}>This field is required</div>}
            </Field>
            <Field label="Phone" required>
              <Inp invalid={saleAttempted && !customer.phone.trim()} value={customer.phone} onChange={(e) => setCustomer((c) => ({ ...c, phone: e.target.value }))} />
              {saleAttempted && !customer.phone.trim() && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 4 }}>This field is required</div>}
            </Field>
            <Field label="Address" required>
              <Inp invalid={saleAttempted && !customer.address.trim()} value={customer.address} onChange={(e) => setCustomer((c) => ({ ...c, address: e.target.value }))} />
              {saleAttempted && !customer.address.trim() && <div style={{ color: "#ef4444", fontSize: 11, marginTop: 4 }}>This field is required</div>}
            </Field>
            <Field label="Order Source">
              <Sel value={customer.orderSource} onChange={(e) => setCustomer((c) => ({ ...c, orderSource: e.target.value }))}>
                <option>Website</option>
                <option>Phone</option>
                <option>Walk-in</option>
                <option>Other</option>
              </Sel>
            </Field>
            <Field label="Scan Barcode">
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto auto", gap: 8, alignItems: "center" }}>
                <div style={{ position: "relative" }}>
                  <ScanLine size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94a3b8" }} />
                  <Inp
                    ref={scanner.inputRef}
                    value={scanner.scanInput}
                    onChange={(e) => scanner.setScanInput(e.target.value)}
                    onBlur={() => scanner.focusInput(40)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        scanner.handleManualSubmit();
                      }
                    }}
                    placeholder="Scan or type unit barcode ..."
                    style={{ paddingLeft: 33 }}
                  />
                </div>
                <Btn onClick={scanner.handleManualSubmit} disabled={!scanner.scanInput.trim()}>
                  <Barcode size={14} /> Scan
                </Btn>
                <Btn
                  variant="ghost"
                  onClick={scanner.openCameraScanner}
                  disabled={!scanner.cameraSupported || scanner.isCameraStarting}
                  title={!scanner.cameraSupported ? "Camera not supported" : "Scan with Camera"}
                >
                  <Camera size={14} /> {scanner.isCameraStarting ? "Starting..." : "Scan with Camera"}
                </Btn>
              </div>
              <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "#64748b" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><input type="checkbox" checked={scanner.beepEnabled} onChange={(e) => scanner.setBeepEnabled(e.target.checked)} /> Beep on success</label>
                {!scanner.cameraSupported && <span style={{ color: "#ef4444" }}>Camera not supported</span>}
              </div>
            </Field>
            <Field label="Find Product">
              <Inp value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by product name or SKU" />
            </Field>
            <div style={{ maxHeight: 160, overflowY: "auto", border: "1px solid #e2e8f0", borderRadius: 10, marginBottom: 14 }}>
              {filteredProducts.map((p) => {
                const count = inStockCount(p.id);
                return (
                  <button
                    key={p.id}
                    onClick={() => setSelectedProductId(p.id)}
                    style={{ width: "100%", border: "none", borderBottom: "1px solid #f1f5f9", background: selectedProductId === p.id ? "#eef2ff" : "#fff", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", textAlign: "left" }}
                  >
                    <span style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>{p.name} <span style={{ color: "#6b7280", fontFamily: "monospace" }}>({p.sku})</span></span>
                    <span style={{ fontSize: 11, color: count > 0 ? "#10b981" : "#ef4444", fontWeight: 700 }}>{count} in stock</span>
                  </button>
                );
              })}
            </div>

            {selectedProduct && (
              <div>
                <div style={{ fontSize: 12, fontWeight: 800, color: "#334155", marginBottom: 8 }}>Available Units - {selectedProduct.name}</div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(190px,1fr))", gap: 8 }}>
                  {availableUnits.map((u) => {
                    const selected = cart.some((c) => c.unitId === u.unitId);
                    return (
                      <button
                        key={u.unitId}
                        onClick={() => addOrRemoveUnit(u)}
                        style={{ border: selected ? "1.5px solid #6c3bff" : "1px solid #e2e8f0", borderRadius: 10, background: selected ? "#f5f3ff" : "#fff", textAlign: "left", cursor: "pointer", padding: 8 }}
                      >
                        <BarcodeImg code={u.unitId} bW={1.05} h={24} style={{ maxWidth: 165 }} />
                        <div style={{ fontSize: 10, color: "#6c3bff", fontFamily: "monospace", fontWeight: 700 }}>{u.unitId}</div>
                        <UnitChip status={u.status} />
                      </button>
                    );
                  })}
                  {availableUnits.length === 0 && <div style={{ fontSize: 12, color: "#94a3b8" }}>No sellable units available.</div>}
                </div>
              </div>
            )}
          </Card>

          <Card style={{ padding: 18 }}>
            <div style={{ fontWeight: 800, marginBottom: 10 }}>Cart</div>
            {cart.length === 0 && <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 10 }}>No units selected.</div>}
            {cart.map((item) => (
              <div key={item.unitId} style={{ display: "flex", gap: 8, alignItems: "center", borderBottom: "1px solid #f1f5f9", padding: "8px 0" }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#0f172a" }}>{item.productName}</div>
                  <div style={{ fontSize: 10, color: "#6c3bff", fontFamily: "monospace" }}>{item.unitId}</div>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700 }}>{fmt(item.price)}</div>
                <Btn small variant="danger" onClick={() => setCart((prev) => prev.filter((x) => x.unitId !== item.unitId))}><Trash2 size={12} /></Btn>
              </div>
            ))}
            <div style={{ marginTop: 10, fontSize: 14, fontWeight: 900 }}>Total: {fmt(cart.reduce((sum, row) => sum + row.price, 0))}</div>
            {errorMsg && <div style={{ marginTop: 8, color: "#ef4444", fontSize: 12 }}>{errorMsg}</div>}
            <div style={{ marginTop: 10 }}>
              <Btn onClick={confirmSale} disabled={isSaving || cart.length === 0 || !customer.customerName.trim() || !customer.phone.trim() || !customer.address.trim()} full>
                {isSaving ? <><Loader2 size={14} /> Processing...</> : <><CircleDollarSign size={14} /> Confirm Sale</>}
              </Btn>
            </div>
          </Card>
        </div>
      )}

      {tab === "history" && (
        <Card style={{ overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #f1f5f9" }}>
            <div style={{ fontWeight: 800, color: "#0f172a" }}>Order History</div>
            <div style={{ display: "flex", gap: 8 }}>
              <Btn small variant="ghost" onClick={() => exportSalesCsv(sales)}><Download size={12} /> Export CSV</Btn>
              <Btn small variant="ghost" onClick={() => printSalesReport(sales)}><Printer size={12} /> Export PDF</Btn>
            </div>
          </div>
          <div style={{ padding: "10px 16px", borderBottom: "1px solid #f8fafc", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <Inp value={historySearch} onChange={(e) => setHistorySearch(e.target.value)} placeholder="Search sale ID, customer, phone, unit" style={{ minWidth: 240, flex: 1 }} />
            <Sel value={historyStatus} onChange={(e) => setHistoryStatus(e.target.value)} style={{ width: "auto" }}>
              <option value="ALL">All Status</option>
              <option>Pending Delivery</option>
              <option>In Courier</option>
              <option>Delivered</option>
              <option>Cancelled</option>
            </Sel>
            <span style={{ marginLeft: "auto", fontSize: 11, color: "#94a3b8" }}>{filteredHistory.length} orders</span>
          </div>
          <Tbl
            cols={["Sale ID", "Customer", "Date", "Items", "Total", "Status", "Update"]}
            rows={filteredHistory}
            renderRow={(sale, i) => (
              <TR key={sale.id} i={i}>
                <TD mono bold color="#6c3bff">{sale.id}</TD>
                <TD>
                  <div style={{ fontWeight: 700 }}>{sale.customerName}</div>
                  <div style={{ fontSize: 11, color: "#94a3b8" }}>{sale.phone}</div>
                </TD>
                <TD>{fmtDt(sale.saleDate)}</TD>
                <TD>{sale.unitIds.length}</TD>
                <TD bold>{fmt(sale.totalAmount)}</TD>
                <TD><Badge label={sale.status} color={SALE_STATUS[sale.status] || "#64748b"} /></TD>
                <TD>
                  <Sel disabled={sale.status === "Cancelled" && !!sale.returnConfirmedAt} value={sale.status} onChange={(e) => updateSaleStatus(sale, e.target.value)} style={{ width: 160 }}>
                    <option>Pending Delivery</option>
                    <option>In Courier</option>
                    <option>Delivered</option>
                    <option>Cancelled</option>
                  </Sel>
                  {sale.status === "Cancelled" && sale.returnConfirmedAt && <div style={{ fontSize: 10, color: "#ef4444", marginTop: 2 }}>Locked after return processed</div>}
                </TD>
              </TR>
            )}
          />
        </Card>
      )}

      {tab === "returns" && (
        <Card style={{ overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #f1f5f9", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <Inp value={returnSearch} onChange={(e) => setReturnSearch(e.target.value)} placeholder="Search by customer, unit ID, product" style={{ maxWidth: 320 }} />
            <Btn small onClick={() => processReturns(bulkUnits, "RESTOCK")} disabled={bulkUnits.length === 0 || isReturnProcessing}><Check size={12} /> Restock Selected</Btn>
            <Btn small variant="danger" onClick={() => processReturns(bulkUnits, "DAMAGED")} disabled={bulkUnits.length === 0 || isReturnProcessing}><Trash2 size={12} /> Damaged Selected</Btn>
            <span style={{ marginLeft: "auto", fontSize: 11, color: "#94a3b8" }}>{filteredReturns.length} pending returns</span>
          </div>
          <Tbl
            cols={["", "Unit", "Product", "Customer", "Sale", "Return Initiated", "Action"]}
            rows={filteredReturns}
            renderRow={(u, i) => {
              const checked = bulkUnits.includes(u.unitId);
              return (
                <TR key={u.unitId} i={i}>
                  <TD>
                    <input type="checkbox" checked={checked} onChange={() => setBulkUnits((prev) => (checked ? prev.filter((id) => id !== u.unitId) : [...prev, u.unitId]))} />
                  </TD>
                  <TD mono color="#6c3bff" bold>{u.unitId}</TD>
                  <TD>{u.productName}</TD>
                  <TD>{u.customerName}</TD>
                  <TD mono>{u.saleId}</TD>
                  <TD>{fmtDt(u.returnInitiatedAt)}</TD>
                  <TD>
                    <div style={{ display: "flex", gap: 6 }}>
                      <Btn small onClick={() => processReturns([u.unitId], "RESTOCK")} disabled={isReturnProcessing}>Restock</Btn>
                      <Btn small variant="danger" onClick={() => processReturns([u.unitId], "DAMAGED")} disabled={isReturnProcessing}>Damaged</Btn>
                    </div>
                  </TD>
                </TR>
              );
            }}
          />
        </Card>
      )}

      {scanner.cameraOpen && (
        <Modal title="Scan with Camera" onClose={scanner.closeCameraScanner}>
          <div style={{ position: "relative", borderRadius: 12, overflow: "hidden", border: "1px solid #e2e8f0", background: "#000" }}>
            <video ref={scanner.videoRef} style={{ width: "100%", maxHeight: 420, display: "block", objectFit: "cover" }} muted playsInline />
            <div style={{ position: "absolute", inset: "20% 18%", border: "2px solid #22c55e", borderRadius: 14, boxShadow: "0 0 0 9999px #00000055" }} />
          </div>
          <div style={{ marginTop: 10, color: "#64748b", fontSize: 12 }}>{scanner.scanningStatus || "Hold steady over barcode"}</div>
          {scanner.isCameraStarting && <div style={{ marginTop: 8, color: "#64748b", fontSize: 12 }}>Starting camera...</div>}
          {scanner.cameraError && <div style={{ marginTop: 8, color: "#ef4444", fontSize: 12 }}>{scanner.cameraError}</div>}
          <div style={{ marginTop: 14, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Btn variant="ghost" onClick={scanner.toggleTorch} disabled={!scanner.torchSupported}>{scanner.torchOn ? "Torch Off" : "Torch On"}</Btn>
            <Btn variant="ghost" onClick={scanner.closeCameraScanner}>Close</Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

const NAV_SECTIONS = [
  { label: "OVERVIEW", items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }] },
  {
    label: "UNIT TRACKING",
    items: [
      { id: "addstock", label: "Add Stock Batch", icon: Plus, badge: "NEW" },
      { id: "scan", label: "Warehouse Scan", icon: ScanLine, highlight: true },
      { id: "units", label: "Unit Tracker", icon: PackageSearch },
      { id: "batches", label: "Batch Manager", icon: Layers },
    ],
  },
  {
    label: "INVENTORY",
    items: [
      { id: "products", label: "Products", icon: Package },
      { id: "labeldesigner", label: "Label Designer", icon: Printer },
      { id: "categories", label: "Categories", icon: Tag },
      { id: "warehouses", label: "Warehouses", icon: Warehouse },
    ],
  },
  {
    label: "OPERATIONS",
    items: [
      { id: "sales", label: "POS / Sales", icon: ShoppingCart },
      { id: "suppliers", label: "Suppliers", icon: Store },
      { id: "users", label: "Users", icon: Users },
    ],
  },
];

function Toasts({ toasts }) {
  return (
    <div style={{ position: "fixed", top: 14, right: 14, zIndex: 1200, display: "flex", flexDirection: "column", gap: 8 }}>
      {toasts.map((t) => (
        <div key={t.id} style={{ minWidth: 220, padding: "10px 14px", borderRadius: 10, color: t.type === "error" ? "#991b1b" : "#065f46", background: t.type === "error" ? "#fee2e2" : "#d1fae5", border: `1px solid ${t.type === "error" ? "#fecaca" : "#a7f3d0"}`, fontSize: 12, fontWeight: 700 }}>
          {t.message}
        </div>
      ))}
    </div>
  );
}

function NotificationBell({ notifications, onOpenNotification }) {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState([]);
  const wrapRef = useRef(null);

  useEffect(() => {
    const liveIds = new Set(notifications.map((n) => n.id));
    setReadIds((prev) => prev.filter((id) => liveIds.has(id)));
  }, [notifications]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const unreadCount = notifications.filter((n) => !readIds.includes(n.id)).length;

  const markRead = (id) => {
    setReadIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const getIcon = (type) => {
    if (type === "pending") return <Clock size={14} color="#f59e0b" />;
    if (type === "low_stock") return <Package size={14} color="#ef4444" />;
    if (type === "return_pending") return <RefreshCw size={14} color="#0ea5e9" />;
    return <Bell size={14} color="#64748b" />;
  };

  return (
    <div ref={wrapRef} style={{ position: "relative" }}>
      <button onClick={() => setOpen((v) => !v)} style={{ background: "none", border: "none", cursor: "pointer", position: "relative", padding: 2 }}>
        <Bell size={19} color="#64748b" />
        {unreadCount > 0 && (
          <span style={{ position: "absolute", top: -4, right: -6, background: "#ef4444", color: "#fff", borderRadius: 99, minWidth: 16, height: 16, fontSize: 9, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 4px" }}>
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <Card style={{ position: "absolute", right: 0, top: 28, width: 340, maxHeight: 380, overflowY: "auto", zIndex: 1200 }}>
          <div style={{ padding: "12px 14px", borderBottom: "1px solid #f1f5f9", fontSize: 13, fontWeight: 800, color: "#0f172a" }}>Notifications</div>
          {notifications.length === 0 && <div style={{ padding: 16, fontSize: 12, color: "#94a3b8" }}>No active notifications.</div>}
          {notifications.map((n) => {
            const isRead = readIds.includes(n.id);
            return (
              <button
                key={n.id}
                onClick={() => {
                  markRead(n.id);
                  onOpenNotification(n);
                  setOpen(false);
                }}
                style={{ width: "100%", textAlign: "left", border: "none", borderBottom: "1px solid #f8fafc", background: isRead ? "#fff" : "#f8fafc", padding: "10px 12px", cursor: "pointer" }}
              >
                <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                  <div style={{ marginTop: 2 }}>{getIcon(n.type)}</div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#0f172a" }}>{n.title}</div>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>{n.description}</div>
                  </div>
                  {!isRead && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        markRead(n.id);
                      }}
                      style={{ border: "none", background: "transparent", color: "#6c3bff", fontSize: 10, fontWeight: 700, cursor: "pointer" }}
                    >
                      Mark read
                    </button>
                  )}
                </div>
              </button>
            );
          })}
        </Card>
      )}
    </div>
  );
}

export default function App() {
  const [appState, setAppState] = useState(SEED);
  const dispatch = useCallback((action) => setAppState((prev) => appReducer(prev, action)), []);
  const [page, setPage] = useState("dashboard");
  const [salesTabTarget, setSalesTabTarget] = useState(null);
  const [side, setSide] = useState(true);
  const [toasts, setToasts] = useState([]);

  const notify = useCallback((type, message) => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const pending = appState.units.filter((u) => u.status === "PENDING").length;
  const inStock = appState.units.filter((u) => u.status === "IN_STOCK").length;
  const allNav = NAV_SECTIONS.flatMap((s) => s.items);

  const notifications = useMemo(() => {
    const lowStockThreshold = 5;
    const pendingCount = appState.units.filter((u) => u.status === "PENDING").length;
    const returnPendingCount = appState.units.filter((u) => u.status === "RETURN_PENDING").length;
    const lowStockProducts = appState.products
      .map((p) => ({
        ...p,
        inStock: appState.units.filter((u) => u.productId === p.id && u.status === "IN_STOCK").length,
      }))
      .filter((p) => p.inStock <= lowStockThreshold);

    const list = [];
    if (pendingCount > 0) {
      list.push({
        id: "pending-scan",
        type: "pending",
        title: "Pending Warehouse Scans",
        description: `${pendingCount} unit${pendingCount > 1 ? "s" : ""} waiting to be confirmed`,
        page: "scan",
      });
    }

    for (const p of lowStockProducts) {
      list.push({
        id: `low-${p.id}`,
        type: "low_stock",
        title: `Low stock: ${p.name}`,
        description: `${p.inStock} in stock (threshold ${lowStockThreshold})`,
        page: "products",
      });
    }

    if (returnPendingCount > 0) {
      list.push({
        id: "return-pending",
        type: "return_pending",
        title: "Return Confirmation Required",
        description: `${returnPendingCount} unit${returnPendingCount > 1 ? "s" : ""} awaiting return confirmation`,
        page: "sales",
        tab: "returns",
      });
    }

    return list;
  }, [appState.units, appState.products]);

  const handleOpenNotification = useCallback((notification) => {
    if (notification.page === "sales" && notification.tab) {
      setSalesTabTarget(notification.tab);
    }
    setPage(notification.page);
  }, []);

  return (
    <div style={{ display: "flex", height: "100vh", background: "#f0f2ff", fontFamily: "'DM Sans','Segoe UI',sans-serif", overflow: "hidden" }}>
      <Toasts toasts={toasts} />
      <aside style={{ width: side ? 256 : 0, minWidth: side ? 256 : 0, background: "#0d0820", display: "flex", flexDirection: "column", transition: "width 0.22s,min-width 0.22s", overflow: "hidden", boxShadow: "3px 0 24px #00000044" }}>
        <div style={{ padding: "20px 18px 16px", borderBottom: "1px solid #ffffff0e" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, background: "linear-gradient(135deg,#6c3bff,#a855f7)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 14px #6c3bff55" }}>
              <Boxes size={21} color="#fff" />
            </div>
            <div>
              <div style={{ color: "#fff", fontWeight: 900, fontSize: 14, letterSpacing: "-0.01em" }}>Ammarah</div>
              <div style={{ color: "#a855f7", fontWeight: 800, fontSize: 9, letterSpacing: "0.14em", textTransform: "uppercase" }}>Inventory Pro</div>
            </div>
          </div>
        </div>
        <div style={{ margin: "10px 12px", background: "#ffffff08", borderRadius: 10, padding: "9px 12px" }}>
          <div style={{ fontSize: 9, color: "#64748b", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 5 }}>Live Unit Status</div>
          <div style={{ display: "flex", gap: 6 }}>
            {[{ v: pending, label: "PENDING", color: "#f59e0b" }, { v: inStock, label: "IN STOCK", color: "#10b981" }, { v: appState.units.length, label: "TOTAL", color: "#c4b5fd" }].map((s) => (
              <div key={s.label} style={{ flex: 1, textAlign: "center" }}>
                <div style={{ fontSize: 16, fontWeight: 900, color: s.color }}>{s.v}</div>
                <div style={{ fontSize: 8, color: s.color + "99", fontWeight: 700 }}>{s.label}</div>
              </div>
            ))}
          </div>
        </div>
        <nav style={{ flex: 1, padding: "4px 10px", overflowY: "auto" }}>
          {NAV_SECTIONS.map((section) => (
            <div key={section.label} style={{ marginBottom: 4 }}>
              <div style={{ fontSize: 9, fontWeight: 800, color: "#334155", letterSpacing: "0.1em", padding: "8px 10px 4px", textTransform: "uppercase" }}>{section.label}</div>
              {section.items.map((n) => {
                const active = page === n.id;
                return (
                  <button key={n.id} onClick={() => setPage(n.id)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, padding: "9px 10px", borderRadius: 9, border: "none", background: active ? (n.highlight ? "linear-gradient(135deg,#10b98122,#05966922)" : "linear-gradient(135deg,#6c3bff22,#a855f714)") : "transparent", color: active ? (n.highlight ? "#34d399" : "#c4b5fd") : "#64748b", fontWeight: active ? 700 : 400, fontSize: 13, cursor: "pointer", marginBottom: 1, fontFamily: "inherit", textAlign: "left", borderLeft: active ? `3px solid ${n.highlight ? "#10b981" : "#a855f7"}` : "3px solid transparent", transition: "all 0.13s" }}>
                    <n.icon size={16} />
                    <span style={{ whiteSpace: "nowrap", flex: 1 }}>{n.label}</span>
                    {n.id === "scan" && pending > 0 && <span style={{ background: "#f59e0b", color: "#fff", borderRadius: 20, padding: "1px 7px", fontSize: 10, fontWeight: 900 }}>{pending}</span>}
                    {n.badge && !(n.id === "scan" && pending > 0) && <span style={{ background: "#6c3bff", color: "#fff", borderRadius: 20, padding: "1px 6px", fontSize: 8, fontWeight: 800 }}>{n.badge}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <div style={{ padding: "12px 16px", borderTop: "1px solid #ffffff0e" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <div style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0, background: "linear-gradient(135deg,#6c3bff,#ec4899)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 900, color: "#fff" }}>A</div>
            <div>
              <div style={{ color: "#e2e8f0", fontSize: 13, fontWeight: 700 }}>Ammarah</div>
              <div style={{ color: "#475569", fontSize: 10 }}>Warehouse Admin</div>
            </div>
            <LogOut size={14} color="#475569" style={{ marginLeft: "auto", cursor: "pointer" }} />
          </div>
        </div>
      </aside>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <header style={{ background: "#fff", borderBottom: "1px solid #f1f5f9", padding: "12px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", boxShadow: "0 1px 6px #0000000a", flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button onClick={() => setSide((s) => !s)} style={{ background: "none", border: "none", cursor: "pointer", color: "#64748b", padding: 4, borderRadius: 6 }}><Menu size={19} /></button>
            <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 13, color: "#94a3b8" }}>
              <span style={{ color: "#6c3bff", fontWeight: 700 }}>Ammarah Inventory Pro</span>
              <ChevronRight size={12} />
              <span>{allNav.find((n) => n.id === page)?.label}</span>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {pending > 0 && (
              <button onClick={() => setPage("scan")} style={{ background: "#fef9c3", border: "1.5px solid #fcd34d", borderRadius: 9, padding: "5px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, color: "#d97706", fontFamily: "inherit" }}>
                <AlertTriangle size={12} /> {pending} pending scan
              </button>
            )}
            <NotificationBell notifications={notifications} onOpenNotification={handleOpenNotification} />
          </div>
        </header>
        <main style={{ flex: 1, overflowY: "auto", padding: 24 }}>
          {page === "dashboard" && <DashboardPage state={appState} goTo={setPage} />}
          {page === "addstock" && <AddStockPage state={appState} dispatch={dispatch} goTo={setPage} notify={notify} />}
          {page === "scan" && <WarehouseScanPage state={appState} dispatch={dispatch} notify={notify} />}
          {page === "units" && <UnitTrackerPage state={appState} />}
          {page === "batches" && <BatchesPage state={appState} dispatch={dispatch} notify={notify} />}
          {page === "sales" && <SalesPage state={appState} dispatch={dispatch} notify={notify} forcedTab={salesTabTarget} onForcedTabApplied={() => setSalesTabTarget(null)} />}
          {page === "products" && <ProductsPage state={appState} dispatch={dispatch} notify={notify} />}
          {page === "labeldesigner" && <LabelDesignerPage notify={notify} />}
          {page === "categories" && <CategoriesPage state={appState} dispatch={dispatch} />}
          {page === "warehouses" && <WarehousesPage state={appState} dispatch={dispatch} />}
          {page === "suppliers" && <SuppliersPage state={appState} dispatch={dispatch} />}
          {page === "users" && <UsersPage state={appState} dispatch={dispatch} />}
        </main>
      </div>
    </div>
  );
}

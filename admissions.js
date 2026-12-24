import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getDatabase, ref, get, push, set } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const db = getDatabase(app);

const $  = id  => document.getElementById(id);
const $$ = sel => Array.from(document.querySelectorAll(sel));

const FALLBACK_WHATSAPP = "917903147322";

let settings   = null;
let feeChoice  = null;
let submitting = false;

/* ---------- helpers ---------- */
const safe = v => String(v ?? "").replace(/[&<>"']/g, c => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
}[c]));

function anyModalOpen() {
  return ["adm-query-modal", "adm-online-modal"].some(id => {
    const el = $(id);
    return el && !el.hidden;
  });
}

function modal(id, show) {
  const el = $(id);
  if (!el) return;
  el.hidden = !show;
  document.body.style.overflow = anyModalOpen() ? "hidden" : "";
}

function whatsappLink(number, message) {
  const clean = String(number || FALLBACK_WHATSAPP).replace(/\D/g, "");
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}

function getFormObject(form) {
  const o = {};
  for (const [k, v] of new FormData(form).entries()) o[k] = typeof v === "string" ? v : v;
  return o;
}

function setStatus(msg, isHtml = false) {
  const el = $("adm-submit-status");
  if (!el) return;
  if (isHtml) el.innerHTML = msg;
  else el.textContent = msg;
}

/* ---------- load settings from Firebase ---------- */
async function loadSettings() {
  const select = $("adm-class");

  const [mainSnap, classesSnap] = await Promise.all([
    get(ref(db, "website/admissionSettings/main")),
    get(ref(db, "website/admissionSettings/classes"))
  ]);

  if (!mainSnap.exists()) {
    throw new Error("Admission details are not available yet. Please contact the school.");
  }

  settings = mainSnap.val() || {};
  const classes = classesSnap.val() || {};
  settings.classes = classes;

  const entries = Object.entries(classes).filter(([, v]) => v && v.active !== false);

  if (select) {
    if (!entries.length) {
      select.innerHTML = `<option value="">No classes available</option>`;
    } else {
      select.innerHTML =
        `<option value="">Select class</option>` +
        entries.map(([k]) => `<option value="${safe(k)}">${safe(k)}</option>`).join("");
    }
  }

  const upiBox = $("adm-upi");
  if (upiBox) {
    const upi = safe(settings.upiId || "");
    const qr = settings.qrImage
      ? `<img class="adm-qr" src="${safe(settings.qrImage)}" alt="School UPI QR code" loading="lazy">`
      : "";
    upiBox.innerHTML = `
      <div><b>UPI ID:</b> ${upi || "Please contact school"}</div>
      ${qr}
      <p>Pay the exact amount shown below using your UPI app. After payment, enter the UTR number.
      Payment remains pending until the school verifies it.</p>
    `;
  }

  refreshFee();
}

/* ---------- fee calculation ---------- */
function refreshFee() {
  const box = $("adm-fees");
  if (!box) return;

  if (!settings) {
    feeChoice = null;
    box.textContent = "Loading fees…";
    return;
  }

  const select = $("adm-class");
  const className = select ? select.value : "";
  const fee = settings.classes?.[className];

  if (!fee) {
    feeChoice = null;
    box.textContent = "Select your class to see the fee.";
    return;
  }

  const transportOn = Boolean($("adm-transport")?.checked);
  const hostelOn    = Boolean($("adm-hostel")?.checked);

  const parts = {
    admission: Number(fee.admission || 0),
    tuition:   Number(fee.tuition   || 0),
    transport: transportOn ? Number(fee.transport || 0) : 0,
    hostel:    hostelOn    ? Number(fee.hostel    || 0) : 0,
    other:     Number(fee.other     || 0)
  };

  if (Object.values(parts).some(v => !Number.isFinite(v) || v < 0)) {
    feeChoice = null;
    box.textContent = "Fee details are invalid for this class. Please contact the school.";
    return;
  }

  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  feeChoice = { className, transportOn, hostelOn, ...parts, total };

  const labels = [
    ["admission", "Admission fee"],
    ["tuition",   "Tuition fee"],
    ["transport", "Transport fee"],
    ["hostel",    "Hostel fee"],
    ["other",     "Other charges"]
  ];

  box.innerHTML =
    labels.map(([k, label]) =>
      `<div class="adm-fee-line"><span>${label}</span><b>₹${parts[k].toLocaleString("en-IN")}</b></div>`
    ).join("") +
    `<div class="adm-fee-line adm-fee-total"><span>Total payable</span><b>₹${total.toLocaleString("en-IN")}</b></div>`;
}

/* ---------- modal wiring ---------- */
function wireModal() {
  // Multiple buttons with same id -> bind to ALL of them
  $$("#adm-query-open").forEach(b =>
    b.addEventListener("click", () => modal("adm-query-modal", true))
  );
  $$("#adm-online-open").forEach(b =>
    b.addEventListener("click", () => modal("adm-online-modal", true))
  );

  $("adm-query-close")?.addEventListener("click", () => modal("adm-query-modal", false));
  $("adm-online-close")?.addEventListener("click", () => modal("adm-online-modal", false));

  // click on overlay closes
  for (const id of ["adm-query-modal", "adm-online-modal"]) {
    $(id)?.addEventListener("click", e => {
      if (e.target.id === id) modal(id, false);
    });
  }

  // ESC closes
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      modal("adm-query-modal", false);
      modal("adm-online-modal", false);
    }
  });

  $("adm-class")?.addEventListener("change", refreshFee);
  $("adm-transport")?.addEventListener("change", refreshFee);
  $("adm-hostel")?.addEventListener("change", refreshFee);
}

/* ---------- enquiry form ---------- */
function wireQuery() {
  const form = $("adm-query-form");
  if (!form) return;

  form.addEventListener("submit", e => {
    e.preventDefault();
    const d = getFormObject(form);

    if (!d.parentName?.trim() || !d.studentName?.trim() ||
        !/^\d{10}$/.test(d.phone || "") || !d.className?.trim() || !d.query?.trim()) {
      alert("Please fill all fields with a valid 10-digit mobile number.");
      return;
    }

    const message = [
      "Admission enquiry - Gurukul Vidya Mandir",
      `Parent: ${d.parentName}`,
      `Student: ${d.studentName}`,
      `Mobile: ${d.phone}`,
      `Class: ${d.className}`,
      `Query: ${d.query}`
    ].join("\n");

    window.open(whatsappLink(settings?.whatsappNumber, message), "_blank", "noopener");
    modal("adm-query-modal", false);
    form.reset();
  });
}

/* ---------- online application form ---------- */
function wireApplication() {
  const form = $("adm-online-form");
  if (!form) return;

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (submitting) return;

    const d = getFormObject(form);

    // ---- validation ----
    if (!d.studentName?.trim() || !d.fatherName?.trim() || !d.motherName?.trim() || !d.address?.trim()) {
      setStatus("Please fill all required name and address fields.");
      return;
    }
    if (!feeChoice || feeChoice.className !== d.className) {
      setStatus("Please select a class and check its fees.");
      return;
    }
    if (!d.declaration) {
      setStatus("Please accept the declaration.");
      return;
    }
    if (!/^\d{10}$/.test(d.phone || "") || !/^\d{10}$/.test(d.whatsapp || "")) {
      setStatus("Enter valid 10-digit mobile numbers.");
      return;
    }
    if (!/^[A-Za-z0-9]{8,30}$/.test(d.utr || "")) {
      setStatus("Enter a valid UTR/reference number (8–30 letters or digits).");
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (!d.paymentDate || d.paymentDate > today) {
      setStatus("Enter a valid payment date.");
      return;
    }

    submitting = true;
    const btn = $("adm-submit");
    if (btn) btn.disabled = true;
    setStatus("Submitting application…");

    try {
      const applicationRef = push(ref(db, "website/onlineAdmissions"));
      const id = applicationRef.key;

      const application = {
        applicationNumber: id,
        studentName:   d.studentName.trim(),
        dob:           d.dob,
        gender:        d.gender,
        className:     d.className,
        academicSession: settings?.academicSession || "",
        fatherName:    d.fatherName.trim(),
        motherName:    d.motherName.trim(),
        phone:         d.phone,
        whatsapp:      d.whatsapp,
        email:         (d.email || "").trim(),
        address:       d.address.trim(),
        previousSchool:(d.previousSchool || "").trim(),
        transportRequired: Boolean($("adm-transport")?.checked),
        hostelRequired:    Boolean($("adm-hostel")?.checked),
        feeBreakdown:  feeChoice,
        totalAmount:   feeChoice.total,
        utr:           d.utr.trim(),
        paymentDate:   d.paymentDate,
        paymentStatus: "pending_verification",
        admissionStatus: "pending",
        createdAt:     new Date().toISOString()
      };

      await set(applicationRef, application);

      const msg = [
        "Namaste, my online admission application is submitted.",
        `Application No: ${id}`,
        `Student: ${application.studentName}`,
        `Class: ${application.className}`,
        `Hostel: ${application.hostelRequired ? "Yes" : "No"}`,
        `Transport: ${application.transportRequired ? "Yes" : "No"}`,
        `Amount: ₹${application.totalAmount}`,
        `UTR: ${application.utr}`,
        "Payment status: Pending verification",
        "Please verify the payment."
      ].join("\n");

      const waUrl = whatsappLink(settings?.whatsappNumber, msg);
      const win = window.open(waUrl, "_blank", "noopener");

      // Popup blocked? show clickable link in status
      if (win) {
        setStatus(`Application submitted. Application No: ${id}. Payment is pending school verification.`);
      } else {
        setStatus(
          `Application submitted. Application No: <b>${safe(id)}</b>.<br>` +
          `<a href="${safe(waUrl)}" target="_blank" rel="noopener">Tap here to send WhatsApp confirmation</a>`,
          true
        );
      }

           form.reset();

      // reset checkboxes to intended defaults (both optional)
      const tr = $("adm-transport");
      const ho = $("adm-hostel");
      if (tr) tr.checked = false;
      if (ho) ho.checked = false;  

      refreshFee();

    } catch (err) {
      console.error(err);
      setStatus(`Could not submit: ${err.message}`);
    } finally {
      submitting = false;
      if (btn) btn.disabled = false;
    }
  });
}

/* ---------- init ---------- */
wireModal();
wireQuery();
wireApplication();

loadSettings().catch(err => {
  console.error(err);
  const cls = $("adm-class");
  if (cls) cls.innerHTML = `<option value="">Admission unavailable</option>`;
  const upi = $("adm-upi");
  if (upi) upi.textContent = err.message;
  const fees = $("adm-fees");
  if (fees) fees.textContent = "";
});
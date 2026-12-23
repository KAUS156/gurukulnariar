import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getDatabase, ref, get, push, set } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import { firebaseConfig } from "./firebase-config.js";

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const db = getDatabase(app);
const $ = id => document.getElementById(id);
const FALLBACK_WHATSAPP = "917903147322";
let settings = null;
let feeChoice = null;
let submitting = false;

const safe = v => String(v ?? "").replace(/[&<>"']/g, c => ({
  "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
}[c]));

function modal(id, show) {
  const el = $(id);
  if (!el) return;
  el.hidden = !show;
  document.body.style.overflow = show ? "hidden" : "";
}
function whatsappLink(number, message) {
  const clean = String(number || FALLBACK_WHATSAPP).replace(/\D/g, "");
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}
function getFormObject(form) {
  return Object.fromEntries(new FormData(form).entries());
}

async function loadSettings() {
  const [mainSnap, classesSnap] = await Promise.all([
    get(ref(db, "website/admissionSettings/main")),
    get(ref(db, "website/admissionSettings/classes"))
  ]);
  if (!mainSnap.exists()) throw new Error("Admission details are not available yet. Please contact the school.");
  settings = mainSnap.val();
  const classes = classesSnap.val() || {};
  settings.classes = classes;
  const select = $("adm-class");
  select.innerHTML = `<option value="">Select class</option>` +
    Object.entries(classes)
      .filter(([,v]) => v && v.active !== false)
      .map(([k]) => `<option value="${safe(k)}">${safe(k)}</option>`).join("");

  const upi = safe(settings.upiId || "");
  const qr = settings.qrImage ? `<img class="adm-qr" src="${safe(settings.qrImage)}" alt="School UPI QR code">` : "";
  $("adm-upi").innerHTML = `
    <div><b>UPI ID:</b> ${upi || "Please contact school"}</div>
    ${qr}
    <p>Pay the exact amount shown below using your UPI app. After payment, enter the UTR number. Payment remains pending until the school verifies it.</p>
  `;
  refreshFee();
}

function refreshFee() {
  if (!settings) return;
  const className = $("adm-class").value;
  const fee = settings.classes?.[className];
  if (!fee) {
    feeChoice = null;
    $("adm-fees").textContent = "Select your class to see the fee.";
    return;
  }

  const transportOn = Boolean($("adm-transport")?.checked);
  const hostelOn = Boolean($("adm-hostel")?.checked);

  const parts = {
    admission: Number(fee.admission || 0),
    tuition: Number(fee.tuition || 0),
    transport: transportOn ? Number(fee.transport || 0) : 0,
    hostel: hostelOn ? Number(fee.hostel || 0) : 0,
    other: Number(fee.other || 0)
  };

  if (Object.values(parts).some(v => !Number.isFinite(v) || v < 0)) {
    feeChoice = null;
    $("adm-fees").textContent = "Fee details are invalid for this class. Please contact the school.";
    return;
  }

  const total = Object.values(parts).reduce((a,b) => a+b, 0);
  feeChoice = { className, transportOn, hostelOn, ...parts, total };

  const labels = [
    ["admission","Admission fee"],
    ["tuition","Tuition fee"],
    ["transport","Transport fee"],
    ["hostel","Hostel fee"],
    ["other","Other charges"]
  ];

  $("adm-fees").innerHTML = labels.map(([k,label]) =>
    `<div class="adm-fee-line"><span>${label}</span><b>₹${parts[k].toLocaleString("en-IN")}</b></div>`
  ).join("") + `<div class="adm-fee-line adm-fee-total"><span>Total payable</span><b>₹${total.toLocaleString("en-IN")}</b></div>`;
}

function wireModal() {
  $("adm-query-open")?.addEventListener("click", () => modal("adm-query-modal", true));
  $("adm-online-open")?.addEventListener("click", () => modal("adm-online-modal", true));
  $("adm-query-close")?.addEventListener("click", () => modal("adm-query-modal", false));
  $("adm-online-close")?.addEventListener("click", () => modal("adm-online-modal", false));
  for (const id of ["adm-query-modal","adm-online-modal"]) {
    $(id)?.addEventListener("click", e => { if (e.target.id === id) modal(id, false); });
  }
  $("adm-class")?.addEventListener("change", refreshFee);
  $("adm-transport")?.addEventListener("change", refreshFee);
  $("adm-hostel")?.addEventListener("change", refreshFee);
}

function wireQuery() {
  $("adm-query-form")?.addEventListener("submit", e => {
    e.preventDefault();
    const d = getFormObject(e.currentTarget);
    const message = [
      "Admission enquiry - Gurukul Vidya Mandir",
      `Parent: ${d.parentName}`, `Student: ${d.studentName}`,
      `Mobile: ${d.phone}`, `Class: ${d.className}`, `Query: ${d.query}`
    ].join("\n");
    window.open(whatsappLink(settings?.whatsappNumber, message), "_blank", "noopener");
    modal("adm-query-modal", false);
  });
}

function wireApplication() {
  $("adm-online-form")?.addEventListener("submit", async e => {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    const d = getFormObject(form);
    if (!feeChoice || feeChoice.className !== d.className) {
      $("adm-submit-status").textContent = "Please select a class and check its fees.";
      return;
    }
    if (!d.declaration) {
      $("adm-submit-status").textContent = "Please accept the declaration.";
      return;
    }
    if (!/^\d{10}$/.test(d.phone) || !/^\d{10}$/.test(d.whatsapp)) {
      $("adm-submit-status").textContent = "Enter valid 10-digit mobile numbers.";
      return;
    }
    if (!/^[A-Za-z0-9]{8,30}$/.test(d.utr || "")) {
      $("adm-submit-status").textContent = "Enter a valid UTR/reference number (8–30 letters or digits).";
      return;
    }
    const today = new Date().toISOString().slice(0,10);
    if (!d.paymentDate || d.paymentDate > today) {
      $("adm-submit-status").textContent = "Enter a valid payment date.";
      return;
    }

    submitting = true;
    $("adm-submit").disabled = true;
    $("adm-submit-status").textContent = "Submitting application…";

    try {
      const applicationRef = push(ref(db, "website/onlineAdmissions"));
      const id = applicationRef.key;
      const application = {
        applicationNumber: id,
        studentName: d.studentName.trim(),
        dob: d.dob,
        gender: d.gender,
        className: d.className,
        academicSession: settings?.academicSession || "",
        fatherName: d.fatherName.trim(),
        motherName: d.motherName.trim(),
        phone: d.phone,
        whatsapp: d.whatsapp,
        email: d.email || "",
        address: d.address.trim(),
        previousSchool: d.previousSchool || "",
        transportRequired: Boolean($("adm-transport")?.checked),
        hostelRequired: Boolean($("adm-hostel")?.checked),
        feeBreakdown: feeChoice,
        totalAmount: feeChoice.total,
        utr: d.utr.trim(),
        paymentDate: d.paymentDate,
        paymentStatus: "pending_verification",
        admissionStatus: "pending",
        createdAt: new Date().toISOString()
      };
      await set(applicationRef, application);

      $("adm-submit-status").textContent = `Application submitted. Application No: ${id}. Payment is pending school verification.`;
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
      window.open(whatsappLink(settings?.whatsappNumber, msg), "_blank", "noopener");
      form.reset();
      $("adm-transport").checked = false;
      $("adm-hostel").checked = true;
      refreshFee();
    } catch (err) {
      console.error(err);
      $("adm-submit-status").textContent = `Could not submit: ${err.message}`;
    } finally {
      submitting = false;
      $("adm-submit").disabled = false;
    }
  });
}

wireModal();
wireQuery();
wireApplication();
loadSettings().catch(err => {
  console.error(err);
  const cls = $("adm-class");
  if (cls) cls.innerHTML = `<option value="">Admission unavailable</option>`;
  const upi = $("adm-upi");
  if (upi) upi.textContent = err.message;
});
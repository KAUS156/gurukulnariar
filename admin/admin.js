import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  sendEmailVerification
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";

import {
  getDatabase,
  ref,
  onValue,
  get,
  push,
  set,
  update,
  remove
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

import { firebaseConfig } from "../firebase-config.js";

// ========================================
// CONFIGURATION
// ========================================

const ADMIN_EMAIL = "biharbab00@gmail.com";

const CLOUDINARY_CLOUD_NAME = "tfdurkv1";
const CLOUDINARY_UPLOAD_PRESET = "Root123";

const app = getApps().length
  ? getApps()[0]
  : initializeApp(firebaseConfig);

const auth = getAuth(app);
const db = getDatabase(app);

const $ = id => document.getElementById(id);

// ========================================
// TAB CONFIGURATION
// ========================================

const TAB_CONFIG = {
  heroSlides: {
    title: "Hero Slider",
    fields: {
      kicker: "",
      title: "",
      subtitle: "",
      description: "",
      image: "",
      buttonText: "",
      buttonLink: "",
      active: true,
      order: 1
    }
  },

  about: {
    title: "About",
    fields: {
      title: "",
      heading: "",
      content: "",
      image: "",
      active: true
    }
  },

  academic: {
    title: "Academic",
    fields: {
      title: "",
      heading: "",
      content: "",
      className: "",
      subjects: "",
      image: "",
      active: true
    }
  },

  sitePages: {
    title: "Website Pages",
    fields: {
      title: "",
      heading: "",
      content: "",
      image: "",
      active: true
    }
  },

  faculty: {
    title: "Faculty",
    fields: {
      name: "",
      designation: "",
      qualification: "",
      description: "",
      image: "",
      active: true
    }
  },

  newsEvents: {
    title: "News & Events",
    fields: {
      title: "",
      description: "",
      date: "",
      image: "",
      category: "",
      active: true
    }
  },

  gallery: {
    title: "Gallery",
    fields: {
      title: "",
      image: "",
      category: "",
      active: true
    }
  },

  settings: {
    title: "Website Settings",
    fields: {
      schoolName: "Gurukul Vidya Mandir",
      phone: "",
      email: "",
      address: "Nariar, Motipur, Bihar",
      whatsapp: "",
      facebook: "",
      instagram: "",
      youtube: ""
    }
  },

  classes: {
    title: "Classes",
    fields: {
      className: "",
      description: "",
      active: true
    }
  },

  fees: {
    title: "Fees",
    fields: {
      className: "",
      monthly: 0,
      annual: 0,
      admission: 0,
      hostel: 0,
      transport: 0,
      notes: ""
    }
  },

  messages: {
    title: "Contact Messages",
    readOnly: true
  },

  admissionQueries: {
    title: "Admission Queries",
    readOnly: true
  },

  onlineAdmissions: {
    title: "Online Admissions",
    readOnly: true
  }
};

const READ_ONLY_TABS = [
  "messages",
  "admissionQueries",
  "onlineAdmissions"
];

const META_FIELDS = ["updatedAt", "createdAt"];

let currentTab = "heroSlides";
let records = {};
let editingKey = null;
let recordsUnsubscribe = null;
let dashboardUnsubscribers = [];
let busy = false;
let admissionClasses = {};
let applications = {};

// ========================================
// HELPERS
// ========================================

function isAdmin() {
  const user = auth.currentUser;

  return Boolean(
    user &&
    user.emailVerified &&
    user.email?.toLowerCase() === ADMIN_EMAIL
  );
}

function status(id, message, success = false) {
  const element = $(id);

  if (!element) return;

  element.textContent = message || "";
  element.style.color = success ? "green" : "#b42335";
}

function safeText(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function formatTitle(value) {
  return String(value)
    .replace(/([A-Z])/g, " $1")
    .replace(/^./, char => char.toUpperCase());
}

function getErrorMessage(error) {
  const errorMessages = {
    "auth/invalid-credential":
      "Email ya password galat hai. Firebase project check karein.",
    "auth/user-not-found":
      "Admin account Firebase Authentication mein nahi mila.",
    "auth/wrong-password":
      "Password galat hai.",
    "auth/invalid-email":
      "Email format galat hai.",
    "auth/too-many-requests":
      "Bahut attempts hue. Thodi der baad try karein.",
    "auth/operation-not-allowed":
      "Firebase mein Email/Password login enable karein.",
    "auth/network-request-failed":
      "Internet connection check karein.",
    "PERMISSION_DENIED":
      "Firebase Database Rules ne access deny kiya hai.",
    "permission_denied":
      "Firebase Database Rules ne access deny kiya hai."
  };

  if (typeof error === "string") {
    return errorMessages[error] || error;
  }

  return errorMessages[error?.code] ||
    error?.message ||
    "Something went wrong.";
}

function stopRecordsListener() {
  if (recordsUnsubscribe) {
    recordsUnsubscribe();
    recordsUnsubscribe = null;
  }
}

function stopDashboardListeners() {
  dashboardUnsubscribers.forEach(unsubscribe => {
    try { unsubscribe(); } catch {}
  });
  dashboardUnsubscribers = [];
}

// ========================================
// WHATSAPP APPROVAL HELPERS
// ========================================

function normalizeWhatsAppNumber(raw) {
  const digits = String(raw || "").replace(/\D/g, "");

  if (!digits) return "";

  if (digits.length === 10) return `91${digits}`;

  if (digits.length === 11 && digits.startsWith("0")) {
    return `91${digits.slice(1)}`;
  }

  return digits;
}

function buildApprovalMessage(app, id) {
  const student = app.studentName || app.student || app.name || "Student";
  const className = app.className || app.class || "";
  const session = app.academicSession || "";
  const appNo = app.applicationNumber || id;
  const amount = app.totalAmount ?? app.amount ?? app.totalFee ?? 0;
  const utr = app.utr || app.transactionId || "";

  return [
    "Namaste 🙏",
    "",
    `Aapki online admission application *Gurukul Vidya Mandir* me APPROVE ho gayi hai.`,
    "",
    `✅ Application No: ${appNo}`,
    `👨‍🎓 Student: ${student}`,
    `🏫 Class: ${className}${session ? ` (${session})` : ""}`,
    `💰 Amount: ₹${Number(amount || 0).toLocaleString("en-IN")}`,
    utr ? `🔖 UTR: ${utr}` : "",
    "",
    "Kripya admission complete karne ke liye school office se sampark karein aur zaroori documents (Aadhaar, photos, previous marksheet/TC) saath lekar aayein.",
    "",
    "Dhanyawad,",
    "Gurukul Vidya Mandir"
  ].filter(Boolean).join("\n");
}

function openWhatsAppApproval(app, id, preOpenedWindow = null) {
  const rawNumber = app.whatsapp || app.phone || "";
  const waNumber = normalizeWhatsAppNumber(rawNumber);

  if (!waNumber) {
    if (preOpenedWindow) {
      try { preOpenedWindow.close(); } catch {}
    }
    alert("Application me valid WhatsApp/phone number nahi mila.");
    return;
  }

  const message = buildApprovalMessage(app, id);
  const url = `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;

  if (preOpenedWindow && !preOpenedWindow.closed) {
    preOpenedWindow.location.href = url;
  } else {
    window.open(url, "_blank", "noopener");
  }
}

// ========================================
// LOGIN
// ========================================

$("login-form")?.addEventListener("submit", async event => {
  event.preventDefault();

  const form = event.currentTarget;

  const email = String(
    form.elements.namedItem("email")?.value || ""
  ).trim().toLowerCase();

  const password = String(
    form.elements.namedItem("password")?.value || ""
  );

  const button = form.querySelector('button[type="submit"]');

  if (email !== ADMIN_EMAIL) {
    status("login-status", "Unauthorized admin email.");
    return;
  }

  if (!password) {
    status("login-status", "Password enter karein.");
    return;
  }

  if (button) {
    button.disabled = true;
    button.textContent = "Signing in...";
  }

  status("login-status", "Checking admin account...");

  try {
    const credential = await signInWithEmailAndPassword(
      auth, email, password
    );

    await credential.user.reload();

    if (!credential.user.emailVerified) {
      await sendEmailVerification(credential.user);
      await signOut(auth);
      status(
        "login-status",
        "Verification email bhej diya gaya hai. Email verify karke dobara login karein."
      );
      return;
    }

    await credential.user.getIdToken(true);
    status("login-status", "Login successful.", true);

  } catch (error) {
    console.error("Login error:", error);
    status("login-status", getErrorMessage(error));

  } finally {
    if (button) {
      button.disabled = false;
      button.textContent = "Sign In";
    }
  }
});

// ========================================
// AUTH STATE
// ========================================

onAuthStateChanged(auth, async user => {
  if (!user) {
    showLogin();
    return;
  }

  try {
    await user.reload();

    if (
      user.email?.toLowerCase() !== ADMIN_EMAIL ||
      !user.emailVerified
    ) {
      if (!user.emailVerified) {
        try { await sendEmailVerification(user); }
        catch (error) { console.warn(error); }
      }

      await signOut(auth);
      showLogin();
      status("login-status", "Verified admin account se login karein.");
      return;
    }

    await user.getIdToken(true);
    showDashboard();

  } catch (error) {
    console.error("Authentication error:", error);
    showLogin();
    status("login-status", getErrorMessage(error));
  }
});

function showLogin() {
  stopRecordsListener();
  stopDashboardListeners();

  if ($("login-panel")) $("login-panel").hidden = false;
  if ($("app-panel"))   $("app-panel").hidden = true;
  if ($("logout"))      $("logout").hidden = true;
  if ($("user-label"))  $("user-label").textContent = "";
}

function showDashboard() {
  if ($("login-panel")) $("login-panel").hidden = true;
  if ($("app-panel"))   $("app-panel").hidden = false;
  if ($("logout"))      $("logout").hidden = false;
  if ($("user-label"))  $("user-label").textContent = auth.currentUser?.email || "";

  showTab("heroSlides");
  loadDashboardStats();
}

$("logout")?.addEventListener("click", async () => {
  try {
    await signOut(auth);
  } catch (error) {
    alert(getErrorMessage(error));
  }
});

// ========================================
// NAVIGATION
// ========================================

$("tabs")?.addEventListener("click", event => {
  const button = event.target.closest("[data-tab]");
  if (!button) return;

  const tab = button.dataset.tab;

  if (tab === "admissions") {
    showAdmissions();
    return;
  }

  if (!TAB_CONFIG[tab]) return;
  showTab(tab);
});

function setActiveTab(tab) {
  document.querySelectorAll("#tabs [data-tab]").forEach(button => {
    button.classList.toggle("active", button.dataset.tab === tab);
  });
}

function showTab(tab) {
  if (!isAdmin()) return;

  stopRecordsListener();

  currentTab = tab;
  editingKey = null;
  records = {};

  setActiveTab(tab);

  if ($("heading")) $("heading").textContent = TAB_CONFIG[tab].title;
  if ($("toolbar-help")) $("toolbar-help").hidden = false;

  if ($("record-list")) {
    $("record-list").hidden = false;
    $("record-list").replaceChildren();
  }

  if ($("editor")) $("editor").hidden = true;
  if ($("admissions-panel")) $("admissions-panel").hidden = true;

  if ($("add-btn")) {
    $("add-btn").hidden = Boolean(TAB_CONFIG[tab].readOnly);
  }

  loadRecords(tab);
}

// ========================================
// RECORDS
// ========================================

function loadRecords(tab) {
  if (!isAdmin()) return;

  status("save-status", "Loading records...");

  recordsUnsubscribe = onValue(
    ref(db, `website/${tab}`),
    snapshot => {
      records = snapshot.val() || {};
      renderRecords();
      status(
        "save-status",
        `${Object.keys(records).length} record(s) loaded.`,
        true
      );
    },
    error => {
      console.error("Database read error:", error);
      status("save-status", getErrorMessage(error));
    }
  );
}

function renderRecords() {
  const container = $("record-list");
  if (!container) return;

  container.replaceChildren();

  const entries = Object.entries(records);

  if (!entries.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No records found.";
    container.append(empty);
    return;
  }

  entries.forEach(([key, value]) => {
    const card = document.createElement("article");
    card.className = "record";

    const info = document.createElement("div");
    info.className = "record-info";

    const title = document.createElement("h3");
    title.className = "record-title";
    title.textContent =
      value?.title ||
      value?.name ||
      value?.className ||
      value?.schoolName ||
      key;

    const idLine = document.createElement("p");
    idLine.className = "record-id";
    idLine.textContent = `ID : ${key}`;

    info.append(title, idLine);

    const imageUrl =
      value?.image ||
      value?.photo ||
      value?.qrImage ||
      "";

    if (imageUrl && typeof imageUrl === "string") {
      const thumb = document.createElement("img");
      thumb.className = "record-thumb";
      thumb.src = imageUrl;
      thumb.alt = title.textContent || "Thumbnail";
      thumb.loading = "lazy";
      thumb.addEventListener("error", () => thumb.remove());
      info.append(thumb);
    }

    const actions = document.createElement("div");
    actions.className = "record-actions";

    if (!READ_ONLY_TABS.includes(currentTab)) {
      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "edit-btn";
      editButton.textContent = "Edit";
      editButton.addEventListener("click", () => {
        openEditor(key, value);
      });
      actions.append(editButton);
    }

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "delete-btn";
    deleteButton.textContent = "Delete";
    deleteButton.addEventListener("click", async () => {
      if (!confirm("Kya aap is record ko delete karna chahte hain?")) return;

      try {
        await remove(ref(db, `website/${currentTab}/${key}`));
        status("save-status", "Record deleted.", true);
      } catch (error) {
        console.error(error);
        status("save-status", getErrorMessage(error));
      }
    });
    actions.append(deleteButton);

    card.append(info, actions);
    container.append(card);
  });
}

// ========================================
// ADD RECORD
// ========================================

$("add-btn")?.addEventListener("click", () => {
  if (!isAdmin()) return;
  if (READ_ONLY_TABS.includes(currentTab)) return;

  const defaults = TAB_CONFIG[currentTab]?.fields || {
    title: "",
    description: ""
  };

  openEditor(null, defaults);
});

// ========================================
// EDIT RECORD — schema-based
// ========================================

function openEditor(key, value = {}) {
  if (!isAdmin()) return;

  editingKey = key;

  const fieldsContainer = $("fields");
  if (!fieldsContainer) return;

  fieldsContainer.replaceChildren();

  if ($("editor-title")) {
    $("editor-title").textContent =
      key ? "Edit Record" : "Add New Record";
  }

  const schema = TAB_CONFIG[currentTab]?.fields || {
    title: "",
    description: ""
  };

  const merged = {};
  Object.entries(schema).forEach(([field, defaultValue]) => {
    if (value && Object.prototype.hasOwnProperty.call(value, field)) {
      merged[field] = value[field];
    } else {
      merged[field] = defaultValue;
    }
  });

  Object.entries(merged).forEach(([field, fieldValue]) => {
    const wrapper = document.createElement("div");
    wrapper.style.marginBottom = "14px";

    const label = document.createElement("label");
    label.textContent = formatTitle(field);

    let input;

    if (typeof fieldValue === "boolean") {
      input = document.createElement("select");
      input.innerHTML = `
        <option value="true">Yes</option>
        <option value="false">No</option>
      `;
      input.value = String(fieldValue);

    } else if (typeof fieldValue === "number") {
      input = document.createElement("input");
      input.type = "number";
      input.step = "any";
      input.value = fieldValue;

    } else if (/content|description|notes|subjects/i.test(field)) {
      input = document.createElement("textarea");
      input.rows = 5;
      input.value = safeText(fieldValue);

    } else {
      input = document.createElement("input");
      input.type = /image|photo/i.test(field) ? "url" : "text";
      input.value =
        typeof fieldValue === "object" && fieldValue !== null
          ? JSON.stringify(fieldValue)
          : safeText(fieldValue);
    }

    input.dataset.field = field;
    input.style.width = "100%";
    input.style.marginTop = "7px";

    wrapper.append(label, input);

    if (/image|photo/i.test(field)) {
      const uploadButton = document.createElement("button");
      uploadButton.type = "button";
      uploadButton.textContent = "Upload Image";
      uploadButton.addEventListener("click", () => {
        uploadImage(input, uploadButton);
      });
      wrapper.append(uploadButton);
    }

    fieldsContainer.append(wrapper);
  });

  if ($("editor")) {
    $("editor").hidden = false;
    $("editor").scrollIntoView({ behavior: "smooth", block: "start" });
  }

  status("save-status", "");
}

function closeEditor() {
  editingKey = null;
  if ($("editor")) $("editor").hidden = true;
  if ($("fields")) $("fields").replaceChildren();
}

$("cancel-btn")?.addEventListener("click", closeEditor);
$("cancel-btn-2")?.addEventListener("click", closeEditor);

// ========================================
// SAVE RECORD — only save schema fields
// ========================================

$("record-form")?.addEventListener("submit", async event => {
  event.preventDefault();

  if (!isAdmin() || busy) return;
  if (READ_ONLY_TABS.includes(currentTab)) return;

  busy = true;

  const button = event.currentTarget.querySelector('button[type="submit"]');
  if (button) button.disabled = true;

  try {
    const schema = TAB_CONFIG[currentTab]?.fields || {};
    const data = {};

    $("fields")?.querySelectorAll("[data-field]").forEach(input => {
      const field = input.dataset.field;
      if (!(field in schema)) return;

      const original = editingKey
        ? (records[editingKey]?.[field] ?? schema[field])
        : schema[field];

      const raw = input.value;

      if (input.tagName === "SELECT" && ["true", "false"].includes(raw)) {
        data[field] = raw === "true";

      } else if (typeof original === "number") {
        const number = Number(raw);
        if (!Number.isFinite(number)) {
          throw new Error(`${field} valid number hona chahiye.`);
        }
        data[field] = number;

      } else if (typeof original === "object" && original !== null) {
        try {
          data[field] = JSON.parse(raw);
        } catch {
          throw new Error(`${field} mein valid JSON enter karein.`);
        }

      } else {
        data[field] = raw.trim();
      }
    });

    data.updatedAt = new Date().toISOString();

    const targetRef = editingKey
      ? ref(db, `website/${currentTab}/${editingKey}`)
      : push(ref(db, `website/${currentTab}`));

    await set(targetRef, data);

    status("save-status", "Record saved successfully.", true);
    closeEditor();

  } catch (error) {
    console.error("Save error:", error);
    status("save-status", getErrorMessage(error));

  } finally {
    busy = false;
    if (button) button.disabled = false;
  }
});

// ========================================
// CLOUDINARY IMAGE UPLOAD
// ========================================

async function uploadImage(input, button) {
  const picker = document.createElement("input");
  picker.type = "file";
  picker.accept = "image/jpeg,image/png,image/webp";

  picker.addEventListener("change", async () => {
    const file = picker.files?.[0];
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      alert("Only JPG, PNG and WEBP images are allowed.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Image 5 MB se chhoti honi chahiye.");
      return;
    }

    const oldText = button.textContent;
    button.disabled = true;
    button.textContent = "Uploading...";

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("upload_preset", CLOUDINARY_UPLOAD_PRESET);

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
        { method: "POST", body: formData }
      );

      const result = await response.json();

      if (!response.ok || !result.secure_url) {
        throw new Error(result.error?.message || "Image upload failed.");
      }

      input.value = result.secure_url;
      status("save-status", "Image uploaded. Ab Save Changes karein.", true);

    } catch (error) {
      console.error("Cloudinary error:", error);
      alert(error.message);

    } finally {
      button.disabled = false;
      button.textContent = oldText;
    }
  });

  picker.click();
}

// ========================================
// DASHBOARD STATISTICS
// ========================================

function loadDashboardStats() {
  stopDashboardListeners();

  const paths = [
    ["website/heroSlides", "hero-count"],
    ["website/about", "about-count"],
    ["website/academic", "academic-count"],
    ["website/sitePages", "page-count"],
    ["website/faculty", "faculty-count"],
    ["website/admissionQueries", "query-count"],
    ["website/onlineAdmissions", "admission-count"]
  ];

  paths.forEach(([path, id]) => {
    const unsubscribe = onValue(
      ref(db, path),
      snapshot => {
        const element = $(id);
        if (element) {
          element.textContent = Object.keys(snapshot.val() || {}).length;
        }
      },
      error => { console.warn(path, error); }
    );

    dashboardUnsubscribers.push(unsubscribe);
  });
}

// ========================================
// ADMISSION MANAGEMENT
// ========================================

const SETTINGS_PATH = "website/admissionSettings/main";
const FEES_PATH = "website/admissionSettings/classes";
const APPLICATIONS_PATH = "website/onlineAdmissions";

function showAdmissions() {
  if (!isAdmin()) return;

  stopRecordsListener();
  currentTab = "admissions";
  setActiveTab("admissions");

  if ($("heading")) $("heading").textContent = "Admission Management";
  if ($("toolbar-help")) $("toolbar-help").hidden = true;
  if ($("add-btn")) $("add-btn").hidden = true;
  if ($("record-list")) $("record-list").hidden = true;
  if ($("editor")) $("editor").hidden = true;
  if ($("admissions-panel")) $("admissions-panel").hidden = false;

  loadAdmissionSettings();
  loadAdmissionFees();
  loadApplications();
}

function money(value) {
  return "₹" + Number(value || 0).toLocaleString("en-IN");
}

// ========================================
// ADMISSION SETTINGS
// ========================================

async function loadAdmissionSettings() {
  if (!isAdmin()) return;

  status("admission-settings-status", "Loading...");

  try {
    const snapshot = await get(ref(db, SETTINGS_PATH));
    const data = snapshot.val() || {};
    const form = $("admission-settings-form");
    if (!form) return;

    ["academicSession", "upiId", "qrImage", "whatsappNumber"]
      .forEach(field => {
        const input = form.elements.namedItem(field);
        if (input) input.value = data[field] || "";
      });

    status("admission-settings-status", "Settings loaded.", true);

  } catch (error) {
    console.error(error);
    status("admission-settings-status", getErrorMessage(error));
  }
}

$("admission-settings-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!isAdmin()) return;

  const form = event.currentTarget;
  const data = {};

  ["academicSession", "upiId", "qrImage", "whatsappNumber"]
    .forEach(field => {
      data[field] = String(form.elements.namedItem(field)?.value || "").trim();
    });

  if (!data.academicSession || !data.upiId) {
    status("admission-settings-status", "Academic session aur UPI ID required hain.");
    return;
  }

  try {
    await set(ref(db, SETTINGS_PATH), {
      ...data,
      updatedAt: new Date().toISOString()
    });
    status("admission-settings-status", "Admission settings saved.", true);
  } catch (error) {
    console.error(error);
    status("admission-settings-status", getErrorMessage(error));
  }
});

// ========================================
// CLASS FEES
// ========================================

async function loadAdmissionFees() {
  if (!isAdmin()) return;

  try {
    const snapshot = await get(ref(db, FEES_PATH));
    admissionClasses = snapshot.val() || {};
    renderFeeList();
  } catch (error) {
    console.error(error);
    status("admission-fee-status", getErrorMessage(error));
  }
}

$("admission-fee-form")?.addEventListener("submit", async event => {
  event.preventDefault();
  if (!isAdmin()) return;

  const form = event.currentTarget;
  const className = String(form.elements.namedItem("className")?.value || "").trim();

  if (!className) {
    status("admission-fee-status", "Class name required hai.");
    return;
  }

  const fee = {
    className,
    active: Boolean(form.elements.namedItem("active")?.checked),
    updatedAt: new Date().toISOString()
  };

  for (const field of ["admission", "tuition", "transport", "hostel", "other"]) {
    const value = Number(form.elements.namedItem(field)?.value || 0);
    if (!Number.isFinite(value) || value < 0) {
      status("admission-fee-status", `${field} fee invalid hai.`);
      return;
    }
    fee[field] = value;
  }

  const key = className.replace(/[.#$/\[\]]/g, "_");

  try {
    await set(ref(db, `${FEES_PATH}/${key}`), fee);
    admissionClasses[key] = fee;
    renderFeeList();
    form.reset();
    status("admission-fee-status", "Class fee saved.", true);
  } catch (error) {
    console.error(error);
    status("admission-fee-status", getErrorMessage(error));
  }
});

function renderFeeList() {
  const container = $("admission-fee-list");
  if (!container) return;

  const entries = Object.entries(admissionClasses);

  if (!entries.length) {
    container.innerHTML = "<p>No class fee configured.</p>";
    return;
  }

  container.innerHTML = entries.map(([key, fee]) => `
    <div class="fee-row">
      <div>
        <strong>${escapeHTML(fee.className || key)}</strong>
        <p>
          Admission: ${money(fee.admission)}
          | Tuition: ${money(fee.tuition)}
          | Transport: ${money(fee.transport)}
          | Hostel: ${money(fee.hostel)}
          | Other: ${money(fee.other)}
        </p>
        <small>${fee.active === false ? "Inactive" : "Active"}</small>
      </div>
      <div>
        <button type="button" data-edit-fee="${escapeHTML(key)}">Edit</button>
        <button type="button" data-delete-fee="${escapeHTML(key)}">Delete</button>
      </div>
    </div>
  `).join("");

  container.querySelectorAll("[data-edit-fee]").forEach(button => {
    button.addEventListener("click", () => {
      const fee = admissionClasses[button.dataset.editFee];
      const form = $("admission-fee-form");
      if (!form) return;

      form.elements.namedItem("className").value = fee.className || "";
      ["admission", "tuition", "transport", "hostel", "other"]
        .forEach(field => {
          form.elements.namedItem(field).value = fee[field] ?? 0;
        });
      form.elements.namedItem("active").checked = fee.active !== false;
    });
  });

  container.querySelectorAll("[data-delete-fee]").forEach(button => {
    button.addEventListener("click", async () => {
      const key = button.dataset.deleteFee;
      if (!confirm("Is class fee ko delete karein?")) return;

      try {
        await remove(ref(db, `${FEES_PATH}/${key}`));
        delete admissionClasses[key];
        renderFeeList();
        status("admission-fee-status", "Class fee deleted.", true);
      } catch (error) {
        status("admission-fee-status", getErrorMessage(error));
      }
    });
  });
}

// ========================================
// ADMISSION APPLICATIONS
// ========================================

$("admission-refresh-apps")?.addEventListener("click", loadApplications);

async function loadApplications() {
  if (!isAdmin()) return;

  status("admission-applications-status", "Loading applications...");

  try {
    const snapshot = await get(ref(db, APPLICATIONS_PATH));
    applications = snapshot.val() || {};
    renderApplications();
    status(
      "admission-applications-status",
      `${Object.keys(applications).length} application(s) loaded.`,
      true
    );
  } catch (error) {
    console.error(error);
    status("admission-applications-status", getErrorMessage(error));
  }
}

function renderApplications() {
  const body = $("admission-applications-body");
  if (!body) return;

  const entries = Object.entries(applications);

  if (!entries.length) {
    body.innerHTML = `
      <tr><td colspan="9">No applications found.</td></tr>
    `;
    return;
  }

  body.innerHTML = entries.map(([id, app]) => `
    <tr>
      <td>${escapeHTML(id)}</td>
      <td>${escapeHTML(app.studentName || app.student || app.name || "")}</td>
      <td>${escapeHTML(app.className || app.class || "")}</td>
      <td>${escapeHTML(app.parentName || app.parent || app.fatherName || "")}</td>
      <td>${money(app.totalAmount ?? app.amount ?? app.totalFee ?? 0)}</td>
      <td>${escapeHTML(app.utr || app.transactionId || "Not provided")}</td>
      <td>${escapeHTML(app.paymentStatus || "pending")}</td>
      <td>${escapeHTML(app.admissionStatus || app.status || "pending")}</td>
      <td>
        <button type="button" data-details="${escapeHTML(id)}">Details</button>
        <button type="button" data-paid="${escapeHTML(id)}">Mark Paid</button>
        <button type="button" data-approve="${escapeHTML(id)}">Approve</button>
        <button type="button" data-reject="${escapeHTML(id)}">Reject</button>
      </td>
    </tr>
  `).join("");

  body.querySelectorAll("[data-details]").forEach(button => {
    button.addEventListener("click", () => {
      const app = applications[button.dataset.details];
      alert(JSON.stringify(app, null, 2));
    });
  });

  body.querySelectorAll("[data-paid]").forEach(button => {
    button.addEventListener("click", () => {
      const id = button.dataset.paid;
      if (!confirm("Kya aapne actual bank/UPI statement mein payment verify kar liya hai?")) return;
      updateApplication(id, { paymentStatus: "paid" });
    });
  });

  body.querySelectorAll("[data-approve]").forEach(button => {
    button.addEventListener("click", () => {
      const id = button.dataset.approve;
      const app = applications[id] || {};

      const payStatus = String(app.paymentStatus || "").toLowerCase();
      const isPaid = payStatus === "paid" || payStatus.includes("paid");

      if (!isPaid) {
        alert("Admission approve karne se pehle actual payment verify karein.");
        return;
      }

      if (!confirm("Admission approve karein aur student ke WhatsApp par approval message bhejein?")) return;

      const waWindow = window.open("", "_blank");

      updateApplication(
        id,
        {
          admissionStatus: "approved",
          status: "approved"
        },
        waWindow
      );
    });
  });

  body.querySelectorAll("[data-reject]").forEach(button => {
    button.addEventListener("click", () => {
      const id = button.dataset.reject;
      if (!confirm("Application reject karein?")) return;
      updateApplication(id, {
        admissionStatus: "rejected",
        status: "rejected"
      });
    });
  });
}

async function updateApplication(id, changes, waWindow = null) {
  if (!isAdmin()) return;

  const app = applications[id] || {};

  try {
    await update(ref(db, `${APPLICATIONS_PATH}/${id}`), {
      ...changes,
      reviewedAt: new Date().toISOString(),
      reviewedBy: ADMIN_EMAIL
    });

    await loadApplications();

    if (changes.admissionStatus === "approved") {
      openWhatsAppApproval(app, id, waWindow);
    } else if (waWindow) {
      try { waWindow.close(); } catch {}
    }

  } catch (error) {
    console.error(error);
    if (waWindow) {
      try { waWindow.close(); } catch {}
    }
    alert(getErrorMessage(error));
  }
}

// ========================================
// INITIAL STATE
// ========================================

if ($("app-panel")) $("app-panel").hidden = true;
if ($("login-panel")) $("login-panel").hidden = false;
if ($("logout")) $("logout").hidden = true;

console.info(
  "Gurukul Vidya Mandir Admin initialized:",
  firebaseConfig.projectId
);

// ======================================
// GURUKUL VIDYA MANDIR - WEBSITE ADMIN
// Firebase Authentication + Realtime Database
// Cloudinary Image Upload
// ======================================

import {
  initializeApp,
  getApps
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';

import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
  sendEmailVerification
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';

import {
  getDatabase,
  ref,
  onValue,
  push,
  set,
  remove
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

import { firebaseConfig } from '../firebase-config.js';

// ======================================
// CONFIGURATION
// ======================================

const ADMIN = 'biharbab00@gmail.com';

const CLOUDINARY_CLOUD_NAME = 'tfdurkv1';
const CLOUDINARY_UPLOAD_PRESET = 'Root123';

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp'
];

// ======================================
// FIREBASE INITIALIZATION
// ======================================

const app = getApps().length
  ? getApps()[0]
  : initializeApp(firebaseConfig);

const auth = getAuth(app);
const db = getDatabase(app);

const $ = id => document.getElementById(id);

let tab = 'heroSlides';
let records = {};
let editing = null;
let unsubscribe = null;
let authCheckRunning = false;
let sendingVerificationEmail = false;

console.info('Firebase project:', firebaseConfig.projectId);

// ======================================
// REQUIRED HTML ELEMENTS
// ======================================

const requiredIds = [
  'login-form',
  'login-status',
  'login-panel',
  'app-panel',
  'logout',
  'user-label',
  'tabs',
  'heading',
  'help',
  'add-btn',
  'record-list',
  'editor',
  'editor-title',
  'cancel-btn',
  'record-form',
  'fields',
  'cancel-btn-2',
  'save-status'
];

for (const id of requiredIds) {
  if (!$(id)) {
    throw new Error(`Required HTML element not found: #${id}`);
  }
}

const loginForm = $('login-form');
const recordForm = $('record-form');

// ======================================
// ADMIN WEBSITE SECTIONS
// ======================================

const defs = {
  heroSlides: {
    title: 'Hero Slider',
    help: 'Manage homepage banners.',
    fields: [
      ['kicker', 'Small heading', 'text'],
      ['title', 'Main heading', 'text'],
      ['subtitle', 'Description', 'textarea'],
      ['image', 'Banner image', 'image'],
      ['buttonText', 'Button text', 'text'],
      ['buttonLink', 'Button link', 'text'],
      ['active', 'Show this slide', 'checkbox'],
      ['order', 'Display order', 'number']
    ]
  },

  sitePages: {
    title: 'Pages',
    help: 'Manage school website pages.',
    fields: [
      ['pageId', 'Page ID (about, academics, admissions)', 'text'],
      ['title', 'Page title', 'text'],
      ['content', 'Page content', 'textarea'],
      ['image', 'Featured image', 'image'],
      ['metaTitle', 'SEO title', 'text'],
      ['metaDescription', 'SEO description', 'textarea']
    ]
  },

  faculty: {
    title: 'Faculty',
    help: 'Manage teachers and staff profiles.',
    fields: [
      ['name', 'Full name', 'text'],
      ['designation', 'Designation', 'text'],
      ['qualification', 'Qualification', 'text'],
      ['bio', 'Biography', 'textarea'],
      ['image', 'Profile photo', 'image'],
      ['order', 'Display order', 'number']
    ]
  },

  newsEvents: {
    title: 'News & Events',
    help: 'Manage announcements and events.',
    fields: [
      ['title', 'Title', 'text'],
      ['date', 'Date', 'date'],
      ['description', 'Description', 'textarea'],
      ['image', 'News image', 'image'],
      ['active', 'Publish this item', 'checkbox']
    ]
  },

  gallery: {
    title: 'Gallery',
    help: 'Manage school photographs.',
    fields: [
      ['title', 'Image title', 'text'],
      ['category', 'Category', 'text'],
      ['image', 'Gallery image', 'image'],
      ['date', 'Date', 'date']
    ]
  },

  settings: {
    title: 'Website Settings',
    help: 'Manage school information and SEO.',
    fields: [
      ['schoolName', 'School name', 'text'],
      ['siteTitle', 'Website title', 'text'],
      ['metaDescription', 'Meta description', 'textarea'],
      ['email', 'Public email', 'email'],
      ['phone', 'Public phone', 'text'],
      ['address', 'School address', 'textarea'],
      ['canonicalUrl', 'Website URL', 'url'],
      ['logoUrl', 'School logo', 'image']
    ]
  },

  messages: {
    title: 'Contact Messages',
    help: 'View enquiries submitted by visitors.',
    fields: []
  }
};

// ======================================
// SAFE HTML
// ======================================

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

// ======================================
// CLOUDINARY IMAGE UPLOAD
// ======================================

async function uploadSchoolImage(file) {

  if (!file) return '';

  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('Only JPG, PNG and WEBP images are allowed.');
  }

  if (file.size > MAX_IMAGE_SIZE) {
    throw new Error('Image must be 5 MB or smaller.');
  }

  if (!CLOUDINARY_CLOUD_NAME || !CLOUDINARY_UPLOAD_PRESET) {
    throw new Error('Cloudinary configuration is missing.');
  }

  const formData = new FormData();

  formData.append('file', file);
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/image/upload`,
    {
      method: 'POST',
      body: formData
    }
  );

  let result;

  try {
    result = await response.json();
  } catch {
    throw new Error('Cloudinary returned an invalid response.');
  }

  if (!response.ok || !result.secure_url) {
    throw new Error(
      result.error?.message || 'Cloudinary image upload failed.'
    );
  }

  return result.secure_url;
}

// ======================================
// LOGIN + EMAIL VERIFICATION
// ======================================

loginForm.addEventListener('submit', async event => {

  event.preventDefault();

  const loginData = new FormData(loginForm);

  const email = String(loginData.get('email') || '')
    .trim()
    .toLowerCase();

  const password = String(loginData.get('password') || '');

  $('login-status').textContent = 'Signing in...';

  if (email !== ADMIN.toLowerCase()) {
    $('login-status').textContent =
      'Only the authorized school admin can login.';
    return;
  }

  sendingVerificationEmail = true;

  try {

    const credential = await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    await credential.user.reload();

    const user = auth.currentUser;

    if (!user) {
      throw new Error('Login session not found. Please try again.');
    }

    if (!user.emailVerified) {

      await sendEmailVerification(user);

      $('login-status').textContent =
        'Verification email sent. Inbox/Spam check karein. Verify Email par click karke dobara login karein.';

      await signOut(auth);
      return;
    }

    $('login-status').textContent =
      'Email verified. Checking admin access...';

  } catch (error) {

    console.error('Login error:', error);

    $('login-status').textContent =
      error.code === 'auth/invalid-credential'
        ? 'Email/password galat hai, ya Firebase Authentication mein admin user maujood nahi hai.'
        : error.message;

  } finally {

    sendingVerificationEmail = false;

  }

});

// ======================================
// AUTHORIZATION CHECK
// ======================================

onAuthStateChanged(auth, async user => {

  if (authCheckRunning) return;

  if (!user) {

    $('login-panel').hidden = false;
    $('app-panel').hidden = true;
    $('logout').hidden = true;

    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }

    return;
  }

  authCheckRunning = true;

  try {

    await user.reload();

    const freshUser = auth.currentUser;

    if (!freshUser) return;

    await freshUser.getIdToken(true);

    const email = (freshUser.email || '')
      .trim()
      .toLowerCase();

    if (
      email === ADMIN.toLowerCase() &&
      freshUser.emailVerified === true
    ) {

      $('login-panel').hidden = true;
      $('app-panel').hidden = false;
      $('logout').hidden = false;

      $('user-label').textContent = email;
      $('login-status').textContent = '';

      loadTab();

    } else {

      $('login-panel').hidden = false;
      $('app-panel').hidden = true;
      $('logout').hidden = true;

      if (
        email === ADMIN.toLowerCase() &&
        freshUser.emailVerified !== true
      ) {

        $('login-status').textContent =
          'Admin email verify nahi hai. Login karke verification email bhejein.';

        if (!sendingVerificationEmail) {
          await signOut(auth);
        }

      } else {

        $('login-status').textContent =
          'Access is restricted to the verified school admin account.';

        await signOut(auth);

      }

    }

  } catch (error) {

    console.error('Admin verification error:', error);

    $('login-status').textContent =
      'Admin verification failed: ' + error.message;

  } finally {

    authCheckRunning = false;

  }

});

// ======================================
// LOGOUT
// ======================================

$('logout').onclick = async () => {

  try {

    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }

    await signOut(auth);

  } catch (error) {

    alert('Logout failed: ' + error.message);

  }

};

// ======================================
// NAVIGATION
// ======================================

$('tabs').addEventListener('click', event => {

  const button = event.target.closest('button[data-tab]');

  if (!button) return;
  if (!defs[button.dataset.tab]) return;

  tab = button.dataset.tab;

  document.querySelectorAll('#tabs button').forEach(item => {
    item.classList.toggle('active', item === button);
  });

  loadTab();

});

// ======================================
// ADD / EDIT / CANCEL
// ======================================

$('add-btn').onclick = () => openEditor(null);

$('cancel-btn').onclick = closeEditor;
$('cancel-btn-2').onclick = closeEditor;

// ======================================
// LOAD DATABASE RECORDS
// ======================================

function loadTab() {

  if (
    !auth.currentUser ||
    !auth.currentUser.emailVerified
  ) return;

  const definition = defs[tab];

  if (!definition) return;

  $('heading').textContent = definition.title;
  $('help').textContent = definition.help;

  $('editor').hidden = true;
  $('add-btn').hidden = tab === 'messages';

  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }

  const databaseRef = ref(db, 'website/' + tab);

  unsubscribe = onValue(
    databaseRef,

    snapshot => {

      const raw = snapshot.val() || {};

      if (tab === 'settings') {

        records = (
          raw.schoolName ||
          raw.email ||
          raw.siteTitle ||
          raw.metaDescription
        ) ? { main: raw } : {};

      } else {

        records = raw;

      }

      render();

    },

    error => {

      console.error('Database load error:', error);

      $('record-list').innerHTML =
        '<div class="empty">Unable to load data: ' +
        esc(error.message) + '</div>';

    }
  );

}

// ======================================
// RENDER RECORDS
// ======================================

function render() {

  const entries = Object.entries(records)
    .filter(([, value]) => value && typeof value === 'object');

  if (!entries.length) {

    $('record-list').innerHTML =
      '<div class="empty">No records found.</div>';

    return;
  }

  $('record-list').innerHTML = entries.map(([id, value]) => `

    <article class="record">

      <div>

        <h3>${esc(
          value.title ||
          value.name ||
          value.schoolName ||
          id
        )}</h3>

        <p>
          ${esc(value.date || value.designation || value.subject || '')}
          · ID: ${esc(id)}
        </p>

        ${value.image ? `
          <img
            src="${esc(value.image)}"
            alt="Record image"
            loading="lazy"
            style="width:90px;height:65px;object-fit:cover;border-radius:8px"
          >
        ` : ''}

        ${tab === 'messages' ? `

          <div class="message-body">${esc([
            value.name,
            value.email,
            value.phone,
            value.subject,
            value.message
          ].filter(Boolean).join('\n'))}</div>

        ` : ''}

      </div>

      <div class="record-actions">

        <button type="button" data-edit="${esc(id)}">
          ${tab === 'messages' ? 'View' : 'Edit'}
        </button>

        <button type="button" class="danger" data-delete="${esc(id)}">
          Delete
        </button>

      </div>

    </article>

  `).join('');

  $('record-list').querySelectorAll('[data-edit]').forEach(button => {

    button.onclick = () => openEditor(button.dataset.edit);

  });

  $('record-list').querySelectorAll('[data-delete]').forEach(button => {

    button.onclick = () => deleteRecord(button.dataset.delete);

  });

}

// ======================================
// EDITOR FORM
// ======================================

function openEditor(id) {

  editing = id;

  const value = id ? records[id] || {} : {};

  $('editor').hidden = false;

  $('editor-title').textContent = id
    ? (tab === 'messages' ? 'View message' : 'Edit record')
    : 'Create new ' + defs[tab].title.toLowerCase() + ' record';

  $('fields').innerHTML = '';

  const submitButton =
    recordForm.querySelector('[type="submit"]');

  if (tab === 'messages') {

    $('fields').innerHTML = `

      <div class="field full">

        <label>Message details</label>

        <textarea readonly>${esc(
          JSON.stringify(value, null, 2)
        )}</textarea>

      </div>

    `;

    submitButton.hidden = true;

  } else {

    submitButton.hidden = false;

    for (const [key, label, type] of defs[tab].fields) {

      const wrap = document.createElement('div');

      wrap.className =
        'field ' + (type === 'textarea' ? 'full' : '');

      const current =
        (key === 'pageId' && id ? id : value[key]) ??
        (type === 'checkbox' ? true : '');

      if (type === 'image') {

        wrap.innerHTML = `

          <label>${esc(label)}</label>

          <div class="upload">

            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              data-image="${key}"
            >

            <img
              alt="Image preview"
              src="${esc(current)}"
              style="${current ? '' : 'display:none'}"
            >

          </div>

          <input
            type="hidden"
            name="${key}"
            value="${esc(current)}"
          >

          <small>
            Cloudinary Upload · JPG, PNG, WEBP · Maximum 5 MB
          </small>

        `;

        const fileInput = wrap.querySelector('[type="file"]');
        const preview = wrap.querySelector('img');

        fileInput.onchange = () => {

          const file = fileInput.files?.[0];

          if (!file) return;

          if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {

            alert('Only JPG, PNG and WEBP images are allowed.');

            fileInput.value = '';
            return;

          }

          if (file.size > MAX_IMAGE_SIZE) {

            alert('Image must be 5 MB or smaller.');

            fileInput.value = '';
            return;

          }

          const oldUrl = preview.dataset.objectUrl;

          if (oldUrl) {
            URL.revokeObjectURL(oldUrl);
          }

          const objectUrl = URL.createObjectURL(file);

          preview.dataset.objectUrl = objectUrl;
          preview.src = objectUrl;
          preview.style.display = 'block';

        };

      } else if (type === 'checkbox') {

        wrap.innerHTML = `

          <label>

            <input
              type="checkbox"
              name="${key}"
              ${current ? 'checked' : ''}
            >

            ${esc(label)}

          </label>

        `;

      } else if (type === 'textarea') {

        wrap.innerHTML = `

          <label>

            ${esc(label)}

            <textarea
              name="${key}"
              maxlength="10000"
            >${esc(current)}</textarea>

          </label>

        `;

      } else {

        wrap.innerHTML = `

          <label>

            ${esc(label)}

            <input
              name="${key}"
              type="${type}"
              value="${esc(current)}"
              ${['name', 'title', 'schoolName'].includes(key)
                ? 'maxlength="180"'
                : ''}
            >

          </label>

        `;

      }

      $('fields').append(wrap);

    }

  }

  $('save-status').textContent = '';

  $('editor').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });

}

// ======================================
// CLOSE EDITOR
// ======================================

function closeEditor() {

  $('editor').hidden = true;

  editing = null;

  recordForm.reset();

  $('fields').innerHTML = '';

  $('save-status').textContent = '';

}

// ======================================
// SAVE RECORD - CURRENTTARGET FIX
// ======================================

recordForm.addEventListener('submit', async event => {

  event.preventDefault();

  // Capture the form immediately, before any await.
  const form = event.currentTarget;

  if (!form) {
    $('save-status').textContent = 'Form not found.';
    return;
  }

  if (tab === 'messages') return;

  if (
    !auth.currentUser ||
    !auth.currentUser.emailVerified ||
    (auth.currentUser.email || '').toLowerCase() !== ADMIN.toLowerCase()
  ) {

    $('save-status').textContent =
      'Admin authorization required.';

    return;
  }

  const button = form.querySelector('[type="submit"]');

  if (!button) {

    $('save-status').textContent =
      'Save button not found.';

    return;

  }

  button.disabled = true;

  $('save-status').textContent = 'Saving...';

  try {

    const data = {};

    for (const [key, label, type] of defs[tab].fields) {

      // Use captured form. Never use event.currentTarget after await.
      const element = form.elements.namedItem(key);

      if (!element) continue;

      if (type === 'checkbox') {

        data[key] = element.checked;

      } else if (type === 'image') {

        // Retain old URL when no new image is selected.
        data[key] = element.value || '';

        const fileInput = $('fields').querySelector(
          `[data-image="${key}"]`
        );

        const file = fileInput?.files?.[0];

        if (file) {

          $('save-status').textContent =
            'Uploading image to Cloudinary...';

          data[key] = await uploadSchoolImage(file);

        }

      } else if (type === 'number') {

        data[key] = Number(element.value || 0);

      } else {

        data[key] = String(element.value || '').trim();

      }

    }

    // Page ID is the database key, not a stored field.
    const pageId = data.pageId;
    delete data.pageId;

    data.updatedAt = new Date().toISOString();

    if (tab === 'settings') {

      await set(
        ref(db, 'website/settings'),
        data
      );

    } else {

      let id;

      if (tab === 'sitePages') {

        id = pageId || editing;

        if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {

          throw new Error(
            'Please enter a valid Page ID (letters, numbers, _ or -).'
          );

        }

      } else {

        id = editing || push(ref(db, 'website/' + tab)).key;

      }

      if (!id) {
        throw new Error('Unable to create record ID.');
      }

      await set(
        ref(db, 'website/' + tab + '/' + id),
        data
      );

    }

    $('save-status').textContent = 'Saved successfully.';

    closeEditor();

  } catch (error) {

    console.error('Save error:', error);

    $('save-status').textContent =
      'Save failed: ' + (error.message || 'Unknown error');

  } finally {

    button.disabled = false;

  }

});

// ======================================
// DELETE RECORD
// ======================================

async function deleteRecord(id) {

  if (
    !auth.currentUser ||
    !auth.currentUser.emailVerified ||
    (auth.currentUser.email || '').toLowerCase() !== ADMIN.toLowerCase()
  ) {

    alert('Admin authorization required.');
    return;

  }

  if (!confirm('Delete this record permanently?')) return;

  try {

    await remove(
      ref(db, 'website/' + tab + '/' + id)
    );

    if (editing === id) {
      closeEditor();
    }

    alert('Record deleted successfully.');

  } catch (error) {

    console.error('Delete error:', error);

    alert('Delete failed: ' + error.message);

  }

}

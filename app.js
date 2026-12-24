
import {
  initializeApp,
  getApps,
  getApp
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';

import {
  getDatabase,
  ref,
  onValue,
  push,
  set
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js';

import { firebaseConfig } from './firebase-config.js';

// ========================================
// GURUKUL VIDYA MANDIR
// PUBLIC WEBSITE FIREBASE APP
// ========================================

// DOM helper
const $ = id => document.getElementById(id);

// Safe element text
function setText(id, value) {
  const element = $(id);
  if (element && value !== undefined && value !== null) {
    element.textContent = value;
  }
}

// Safe HTML
function safe(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    char => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]
  );
}

// Firebase object to array
function list(value) {
  return Object.entries(value || {}).map(([id, item]) => ({
    id,
    ...(item || {})
  }));
}

// ========================================
// PAGE INITIALIZATION
// ========================================

setText('year', new Date().getFullYear());

// Mobile navigation
const menuBtn = $('menu-btn');
const nav = $('nav');

if (menuBtn && nav) {
  menuBtn.addEventListener('click', () => {
    nav.classList.toggle('open');
  });
}

document.querySelectorAll('#nav a').forEach(link => {
  link.addEventListener('click', () => {
    nav?.classList.remove('open');
  });
});

// ========================================
// FIREBASE INITIALIZATION
// ========================================

let db = null;

const ready =
  firebaseConfig &&
  Object.values(firebaseConfig).every(
    value =>
      value &&
      !String(value).startsWith('YOUR_')
  );

if (ready) {
  try {
    const app = getApps().length
      ? getApp()
      : initializeApp(firebaseConfig);

    db = getDatabase(app);

    console.log('Firebase connected successfully');

  } catch (error) {
    console.error('Firebase initialization failed:', error);
  }
} else {
  console.error('Firebase configuration is incomplete');
}

// ========================================
// FIREBASE LISTENER
// ========================================

function listen(path, callback) {
  if (!db) {
    console.warn('Firebase unavailable:', path);
    return;
  }

  onValue(
    ref(db, 'website/' + path),

    snapshot => {
      callback(snapshot.val() || {});
    },

    error => {
      console.error(
        'Firebase read error:',
        'website/' + path,
        error.code,
        error.message
      );
    }
  );
}

// ========================================
// WEBSITE SETTINGS
// ========================================

listen('settings', value => {

  if (value.schoolName) {
    setText('school-name', value.schoolName.toUpperCase());
  }

  if (value.email) {
    setText('contact-email', value.email);
  }

  if (value.address) {
    setText('contact-address', value.address);
  }

  if (value.phone) {
    setText('top-contact', value.phone);
  }

  if (value.siteTitle) {
    document.title = value.siteTitle;
  }

  if (value.metaDescription) {
    const meta = document.querySelector(
      'meta[name="description"]'
    );

    if (meta) {
      meta.content = value.metaDescription;
    }
  }
});

// ========================================
// HERO SLIDER
// ========================================

let heroTimer = null;

listen('heroSlides', value => {

  const slides = list(value).filter(
    slide => slide.active !== false
  );

  if (!slides.length) {
    console.warn('No active hero slides found');
    return;
  }

  let index = 0;

  const showSlide = () => {

    const slide = slides[index];

    setText(
      'hero-kicker',
      slide.kicker || 'A brighter future begins here'
    );

    setText(
      'hero-title',
      slide.title ||
      'Where young minds discover their potential.'
    );

    setText('hero-subtitle', slide.subtitle || '');

    const home = $('home');

    if (home && slide.image) {
      home.style.backgroundImage =
        `linear-gradient(90deg,#102a43ed 0%,#102a43b8 48%,#102a4350 100%),url('${slide.image}')`;
    }

    setText(
      'slide-count',
      String(index + 1).padStart(2, '0')
    );

    setText(
      'slide-total',
      String(slides.length).padStart(2, '0')
    );
  };

  showSlide();

  if (heroTimer) {
    clearInterval(heroTimer);
  }

  if (slides.length > 1) {
    heroTimer = setInterval(() => {
      index = (index + 1) % slides.length;
      showSlide();
    }, 5000);
  }
});

// ========================================
// ABOUT SECTION
// ========================================

listen('sitePages', value => {

  const about = value.about || {};

  setText('about-title', about.title);
  setText('about-text', about.content);

  const image = $('about-image');

  if (image && about.image) {
    image.src = about.image;
  }
});

// ========================================
// FACULTY SECTION
// ========================================

listen('faculty', value => {

  const grid = $('faculty-grid');

  if (!grid) return;

  grid.innerHTML = list(value)
    .map(item => `
      <article class="person-card">

        ${
          item.image
            ? `
              <img
                src="${safe(item.image)}"
                alt="${safe(item.name || 'Faculty member')}"
                loading="lazy"
              >
            `
            : `
              <div class="empty-state">
                Faculty photo
              </div>
            `
        }

        <div>
          <h3>${safe(item.name || '')}</h3>

          <p>${safe(item.designation || '')}</p>

          <p>${safe(item.qualification || '')}</p>
        </div>

      </article>
    `)
    .join('') ||
    '<div class="empty-state">Faculty profiles will appear here.</div>';

});

// ========================================
// NEWS AND EVENTS
// ========================================

listen('newsEvents', value => {

  const grid = $('news-grid');

  if (!grid) return;

  grid.innerHTML = list(value)
    .sort((a, b) =>
      (b.date || '').localeCompare(a.date || '')
    )
    .map(item => `
      <article class="news-card">

        ${
          item.image
            ? `
              <img
                src="${safe(item.image)}"
                alt="${safe(item.title || 'School news')}"
                loading="lazy"
              >
            `
            : ''
        }

        <div>

          <small>
            ${safe(item.date || 'SCHOOL UPDATE')}
          </small>

          <h3>${safe(item.title || '')}</h3>

          <p>${safe(item.description || '')}</p>

        </div>

      </article>
    `)
    .join('') ||
    '<div class="empty-state">School updates will appear here.</div>';

});

// ========================================
// GALLERY
// ========================================

listen('gallery', value => {

  const grid = $('gallery-grid');

  if (!grid) return;

  grid.innerHTML = list(value)
    .filter(item => item.image)
    .map(item => `
      <img
        src="${safe(item.image)}"
        alt="${safe(item.title || 'School gallery image')}"
        loading="lazy"
      >
    `)
    .join('') ||
    '<div class="empty-state">Gallery images will appear here.</div>';

});

// ========================================
// CONTACT FORM
// ========================================

const contactForm = $('contact-form');

if (contactForm) {

  contactForm.addEventListener('submit', async event => {

    event.preventDefault();

    // Keep form reference before async operation
    const form = event.currentTarget;

    const status = $('form-status');

    if (!db) {
      if (status) {
        status.textContent =
          'Website is not connected to Firebase. Please contact the school office.';
      }

      return;
    }

    if (!form || !(form instanceof HTMLFormElement)) {
      console.error('Invalid contact form');
      return;
    }

    const submitButton = form.querySelector(
      'button[type="submit"], input[type="submit"]'
    );

    if (submitButton) {
      submitButton.disabled = true;
    }

    if (status) {
      status.textContent = 'Sending your enquiry...';
    }

    const formData = new FormData(form);

    const data = Object.fromEntries(
      formData.entries()
    );

    // Firebase Rules validation
    data.createdAt = new Date().toISOString();

    try {

      const messageRef = push(
        ref(db, 'website/messages')
      );

      await set(messageRef, data);

      if (status) {
        status.textContent =
          'Thank you. Your enquiry has been sent successfully.';
      }

      // Reset only after successful submission
      form.reset();

    } catch (error) {

      console.error(
        'Contact form Firebase error:',
        error.code,
        error.message
      );

      if (status) {
        status.textContent =
          'Unable to send your enquiry. Please try again later.';
      }

    } finally {

      if (submitButton) {
        submitButton.disabled = false;
      }

    }

  });

} else {

  console.warn(
    'Contact form #contact-form not found on this page.'
  );

}

// ========================================
// APP READY
// ========================================

console.log('Gurukul Vidya Mandir app.js loaded successfully');

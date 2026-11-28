"use strict";

/* ---------- Config ---------- */
const API_BASE = "https://mental-health-score-predictor-backend-ulof.onrender.com";
const PREDICT_URL = `${API_BASE}/predict`;
const CIRCUMFERENCE = 2 * Math.PI * 94; // matches r="94" on the meter circle
const SCORE_MAX = 10;

/* Field rules mirror the FastAPI StudentData schema exactly */
const FIELDS = {
  age:                      { type: "int",    min: 10, max: 100, label: "Age" },
  gender:                   { type: "enum",   options: ["Male", "Female"], label: "Gender" },
  country:                  { type: "string", label: "Country" },
  academic_level:           { type: "enum",   options: ["Undergraduate", "Graduate", "High School"], label: "Academic level" },
  most_used_platform:       { type: "enum",   options: ["Facebook", "LinkedIn", "Instagram", "Snapchat", "Twitter", "YouTube", "TikTok", "LINE", "KakaoTalk", "VKontakte", "WhatsApp", "WeChat"], label: "Platform" },
  purpose_of_use:           { type: "enum",   options: ["Networking", "Entertainment", "Education", "News"], label: "Purpose of use" },
  avg_daily_usage_hours:    { type: "float",  min: 0, max: 24, label: "Daily usage" },
  daily_unlocks:            { type: "int",    min: 0, label: "Daily unlocks" },
  study_hours:              { type: "float",  min: 0, max: 24, label: "Study hours" },
  physical_activity_hours:  { type: "float",  min: 0, max: 24, label: "Physical activity" },
  sleep_hours_per_night:    { type: "float",  min: 0, max: 24, label: "Sleep hours" },
  stress_level:             { type: "enum",   options: ["Medium", "Low", "Very High", "High"], label: "Stress level" }
};

/* ---------- Elements ---------- */
const form = document.getElementById("predictForm");
const submitBtn = document.getElementById("submitBtn");
const btnLabel = submitBtn.querySelector(".btn-label");
const resetBtn = document.getElementById("resetBtn");
const meterBar = document.getElementById("meterBar");
const meterWrap = document.querySelector(".meter-wrap");
const scoreValue = document.getElementById("scoreValue");
const riskChip = document.getElementById("riskChip");
const recoText = document.getElementById("recoText");
const recoCard = document.getElementById("recoCard");
const statusCard = document.getElementById("statusCard");
const statusIcon = document.getElementById("statusIcon");
const statusText = document.getElementById("statusText");
const apiStatus = document.getElementById("apiStatus");
const apiStatusText = document.getElementById("apiStatusText");
const toastRegion = document.getElementById("toastRegion");

let countFrame = null;

/* ---------- Helpers ---------- */
function getFieldWrapper(name) {
  const el = form.querySelector(`[name="${name}"]`);
  return el ? el.closest(".field") : null;
}

function setError(name, message) {
  const wrap = getFieldWrapper(name);
  if (!wrap) return;
  const err = wrap.querySelector(".err");
  if (message) {
    wrap.classList.add("invalid");
    err.textContent = message;
  } else {
    wrap.classList.remove("invalid");
    err.textContent = "";
  }
}

function readValue(name) {
  if (FIELDS[name].type === "enum" && name === "stress_level") {
    const checked = form.querySelector('input[name="stress_level"]:checked');
    return checked ? checked.value : "";
  }
  return form.elements[name].value.trim();
}

function validateField(name) {
  const rule = FIELDS[name];
  const raw = readValue(name);

  if (raw === "") { setError(name, `${rule.label} is required.`); return null; }

  if (rule.type === "enum") {
    if (!rule.options.includes(raw)) { setError(name, `Choose a valid ${rule.label.toLowerCase()}.`); return null; }
    setError(name, ""); return raw;
  }
  if (rule.type === "string") { setError(name, ""); return raw; }

  const num = Number(raw);
  if (!Number.isFinite(num)) { setError(name, "Enter a valid number."); return null; }
  if (rule.type === "int" && !Number.isInteger(num)) { setError(name, "Enter a whole number."); return null; }
  if (rule.min !== undefined && num < rule.min) { setError(name, `Must be at least ${rule.min}.`); return null; }
  if (rule.max !== undefined && num > rule.max) { setError(name, `Must be at most ${rule.max}.`); return null; }
  setError(name, ""); return num;
}

function validateAll() {
  const payload = {};
  let firstInvalid = null;
  for (const name of Object.keys(FIELDS)) {
    const value = validateField(name);
    if (value === null) {
      if (!firstInvalid) firstInvalid = name;
    } else {
      payload[name] = value;
    }
  }
  return { payload, firstInvalid };
}

/* ---------- Toasts ---------- */
function showToast(message, type = "success", duration = 4500) {
  const toast = document.createElement("div");
  toast.className = `toast ${type === "error" ? "error" : ""}`;
  toast.setAttribute("role", type === "error" ? "alert" : "status");
  const icon = document.createElement("span");
  icon.textContent = type === "error" ? "⚠️" : "✅";
  const text = document.createElement("span");
  text.textContent = message;
  toast.append(icon, text);
  toastRegion.appendChild(toast);
  setTimeout(() => {
    toast.classList.add("out");
    toast.addEventListener("animationend", () => toast.remove(), { once: true });
  }, duration);
}

/* ---------- Status card ---------- */
function setStatus(state, message) {
  statusCard.dataset.state = state;
  statusText.textContent = message;
  statusIcon.textContent = { idle: "○", loading: "◌", success: "✓", error: "!" }[state];
}

/* ---------- Result rendering ---------- */
function classify(score) {
  if (score >= 7.5) {
    return {
      level: "low",
      label: "Low risk – Healthy range",
      reco: "The predicted score is in a healthy range. Keep up regular sleep, daily movement and balanced screen time, and check in with yourself when routines change."
    };
  }
  if (score >= 6) {
    return {
      level: "moderate",
      label: "Moderate risk – Needs attention",
      reco: "The predicted score is in a middle range. Consider trimming social media time, protecting your sleep window and adding more physical activity. Small changes in these habits add up."
    };
  }
  return {
    level: "high",
    label: "High risk – Support recommended",
    reco: "The predicted score is on the lower side. Reducing late-night screen use, prioritising 7–9 hours of sleep and building in regular exercise can help. Consider talking to a counsellor, doctor or someone you trust."
  };
}

function animateScore(target) {
  cancelAnimationFrame(countFrame);
  const start = performance.now();
  const duration = 1400;
  const step = (now) => {
    const t = Math.min((now - start) / duration, 1);
    const eased = 1 - Math.pow(1 - t, 3);
    scoreValue.textContent = (target * eased).toFixed(2);
    if (t < 1) countFrame = requestAnimationFrame(step);
  };
  countFrame = requestAnimationFrame(step);
}

function renderResult(score) {
  const clamped = Math.max(0, Math.min(score, SCORE_MAX));
  const info = classify(score);

  meterBar.style.strokeDashoffset = CIRCUMFERENCE * (1 - clamped / SCORE_MAX);
  meterWrap.classList.remove("pulse");
  void meterWrap.offsetWidth; // restart animation
  meterWrap.classList.add("pulse");
  animateScore(score);

  riskChip.dataset.level = info.level;
  riskChip.textContent = info.label;
  recoText.textContent = info.reco;

  [recoCard, statusCard].forEach((c) => {
    c.classList.remove("reveal");
    void c.offsetWidth;
    c.classList.add("reveal");
  });
}

function resetResult() {
  cancelAnimationFrame(countFrame);
  meterBar.style.strokeDashoffset = CIRCUMFERENCE;
  scoreValue.textContent = "–";
  riskChip.dataset.level = "none";
  riskChip.textContent = "No prediction yet";
  recoText.innerHTML = "Fill in the form and select <strong>Predict score</strong> to see tailored guidance.";
  setStatus("idle", "Waiting for input");
}

/* ---------- Loading state ---------- */
function setLoading(isLoading) {
  submitBtn.disabled = isLoading;
  submitBtn.classList.toggle("loading", isLoading);
  btnLabel.textContent = isLoading ? "Predicting…" : "Predict score";
}

/* ---------- API errors ---------- */
function describeApiError(status, body) {
  // FastAPI validation errors: { detail: [{ loc: [...], msg: "..." }] }
  if (status === 422 && body && Array.isArray(body.detail)) {
    const messages = body.detail.map((d) => {
      const field = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : "";
      if (FIELDS[field]) setError(field, d.msg);
      return `${FIELDS[field] ? FIELDS[field].label : field}: ${d.msg}`;
    });
    return `The server rejected some values. ${messages.join(" | ")}`;
  }
  if (status >= 500) return "The server hit an error while predicting. Check the FastAPI terminal for details.";
  if (body && typeof body.detail === "string") return body.detail;
  return `Request failed with status ${status}.`;
}

/* ---------- Submit ---------- */
form.addEventListener("submit", async (event) => {
  event.preventDefault();

  const { payload, firstInvalid } = validateAll();
  if (firstInvalid) {
    showToast("Please fix the highlighted fields.", "error");
    const el = form.querySelector(`[name="${firstInvalid}"]`);
    if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.focus({ preventScroll: true }); }
    return;
  }

  setLoading(true);
  setStatus("loading", "Contacting prediction server…");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 70000);

  try {
    const response = await fetch(PREDICT_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    let body = null;
    try { body = await response.json(); } catch (_) { /* non-JSON body */ }

    if (!response.ok) {
      throw new Error(describeApiError(response.status, body));
    }

    const score = Number(body && body.predicted_mental_health_score);
    if (!Number.isFinite(score)) {
      throw new Error("The server replied, but the response did not include a valid score.");
    }

    renderResult(score);
    setStatus("success", "Prediction completed successfully");
    showToast("Prediction complete.", "success");
    setApiState(true);
    if (window.matchMedia("(max-width: 1020px)").matches) {
      document.querySelector(".result-panel").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } catch (err) {
    let message = err.message;
    if (err.name === "AbortError") {
      message = "The request timed out. Make sure the FastAPI server is running and try again.";
    } else if (err instanceof TypeError) {
      message = "Cannot reach the server at " + API_BASE + ". It may be waking up, so wait a minute and try again.";
      setApiState(false);
    }
    setStatus("error", message);
    showToast(message, "error", 7000);
  } finally {
    clearTimeout(timeout);
    setLoading(false);
  }
});

/* ---------- Live validation & reset ---------- */
form.addEventListener("input", (e) => {
  const name = e.target.name;
  if (name && FIELDS[name] && getFieldWrapper(name).classList.contains("invalid")) validateField(name);
});
form.addEventListener("change", (e) => {
  const name = e.target.name;
  if (name && FIELDS[name] && getFieldWrapper(name).classList.contains("invalid")) validateField(name);
});

resetBtn.addEventListener("click", () => {
  form.reset();
  Object.keys(FIELDS).forEach((n) => setError(n, ""));
  resetResult();
});

/* ---------- Server reachability indicator ---------- */
function setApiState(online) {
  apiStatus.dataset.state = online ? "online" : "offline";
  apiStatusText.textContent = online ? "API connected" : "API offline";
}

async function checkServer() {
  try {
    // Any HTTP response (even an error status) proves the server is reachable.
    await fetch(`${API_BASE}/`, { method: "GET" });
    setApiState(true);
  } catch (_) {
    setApiState(false);
  }
}

/* ---------- Init ---------- */
meterBar.style.strokeDashoffset = CIRCUMFERENCE;
checkServer();

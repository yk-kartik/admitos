const form = document.getElementById("load-form");
const applicationInput = document.getElementById("application-id");
const loadButton = document.getElementById("load-button");
const fillButton = document.getElementById("fill-button");
const status = document.getElementById("status");
const section = document.getElementById("matches");
const fieldList = document.getElementById("field-list");
const matchCount = document.getElementById("match-count");

let activeTabId = null;
let handoffFields = [];
let detectedMatches = [];

function setStatus(message) {
  status.textContent = message;
}

function normalize(value) {
  return String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = tabs[0];
  if (!tab?.id || !tab.url) throw new Error("Could not read the active browser tab.");
  return tab;
}

function samePortalHost(currentHost, verifiedHost) {
  return currentHost === verifiedHost || currentHost.endsWith("." + verifiedHost);
}

function renderMatches() {
  fieldList.replaceChildren();
  const matchedIds = new Set(detectedMatches.map((match) => match.fieldId));
  const unmatched = handoffFields.filter((field) => !matchedIds.has(field.id));
  for (const match of detectedMatches) {
    const source = handoffFields.find((field) => field.id === match.fieldId);
    if (!source) continue;
    const exactOption = match.type === "select"
      ? (match.options || []).find((option) => normalize(option.value) === normalize(source.value) || normalize(option.label) === normalize(source.value))
      : null;
    const exactMatchAvailable = match.type !== "select" || Boolean(exactOption);

    const wrapper = document.createElement("label");
    wrapper.className = "field";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = !source.reviewRequired && exactMatchAvailable;
    checkbox.disabled = !exactMatchAvailable;
    checkbox.dataset.matchId = match.matchId;
    const copy = document.createElement("span");
    const heading = document.createElement("strong");
    heading.textContent = source.label + " → " + match.controlLabel
      + (source.reviewRequired ? " · REVIEW REQUIRED" : "")
      + (!exactMatchAvailable ? " · NO EXACT OPTION" : "");
    const detail = document.createElement("small");
    detail.textContent = "Current portal value: " + (match.currentValue || "(empty)") + " · " + source.source;
    const value = document.createElement("span");
    value.className = "value";
    value.textContent = "AdmitOS value: " + source.value
      + (match.type === "select" && exactOption ? " · Portal option: " + exactOption.label : "");
    copy.append(heading, detail, value);
    wrapper.append(checkbox, copy);
    fieldList.append(wrapper);
  }
  if (unmatched.length) {
    const note = document.createElement("p");
    note.className = "footnote";
    note.textContent = unmatched.length + " saved value(s) did not have a clear matching visible field and were not filled.";
    fieldList.append(note);
  }
  matchCount.textContent = detectedMatches.length + " matched";
  fillButton.disabled = detectedMatches.length === 0;
  section.hidden = false;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  loadButton.disabled = true;
  fillButton.disabled = true;
  section.hidden = true;
  setStatus("Checking the active portal and loading your saved application fields…");
  try {
    const applicationId = applicationInput.value.trim();
    if (!applicationId) throw new Error("Enter your AdmitOS application ID.");
    const tab = await getActiveTab();
    activeTabId = tab.id;
    const currentUrl = new URL(tab.url);
    if (currentUrl.protocol !== "https:") throw new Error("Open the secure HTTPS university application portal first.");

    const response = await fetch("https://www.admitos.in/api/applications/" + encodeURIComponent(applicationId) + "/portal-handoff", {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: { Accept: "application/json" }
    });
    const payload = await response.json();
    if (!response.ok || !payload.data) throw new Error(payload.error || "Could not load your application from AdmitOS.");
    const portal = new URL(payload.data.portal.url);
    if (!samePortalHost(currentUrl.hostname, portal.hostname)) {
      throw new Error("This tab does not match the verified portal host (" + portal.hostname + "). Open the verified university portal first.");
    }

    handoffFields = payload.data.fields || [];
    await chrome.scripting.executeScript({ target: { tabId: activeTabId }, files: ["content.js"] });
    const inspected = await chrome.tabs.sendMessage(activeTabId, { type: "ADMITOS_INSPECT" });
    detectedMatches = inspected?.matches || [];
    renderMatches();
    setStatus("Connected to " + portal.hostname + ". Review the proposed field mappings below before filling.");
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Portal handoff failed.");
  } finally {
    loadButton.disabled = false;
  }
});

fillButton.addEventListener("click", async () => {
  fillButton.disabled = true;
  try {
    const selected = Array.from(fieldList.querySelectorAll('input[type="checkbox"]:checked'))
      .map((checkbox) => {
        const match = detectedMatches.find((item) => item.matchId === checkbox.dataset.matchId);
        const source = handoffFields.find((field) => field.id === match?.fieldId);
        return match && source ? { matchId: match.matchId, value: source.value } : null;
      })
      .filter(Boolean);
    if (!selected.length) throw new Error("Select at least one field to fill.");
    const result = await chrome.tabs.sendMessage(activeTabId, { type: "ADMITOS_FILL", fields: selected });
    setStatus("Filled " + (result?.filled?.length || 0) + " visible field(s). Review the university page carefully. Nothing was submitted.");
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "The selected fields could not be filled.");
  } finally {
    fillButton.disabled = false;
  }
});

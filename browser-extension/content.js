(() => {
  if (globalThis.__admitosPortalBridgeInstalled) return;
  globalThis.__admitosPortalBridgeInstalled = true;
  const matches = new Map();

  const rules = [
    ["fullName", /\b(full name|legal name|applicant name)\b/i],
    ["dateOfBirth", /\b(date of birth|birth date|dob)\b/i],
    ["citizenship", /\b(citizenship|nationality)\b/i],
    ["email", /\b(email address|e-mail|email)\b/i],
    ["phone", /\b(phone number|mobile number|telephone|phone|mobile)\b/i],
    ["address", /\b(permanent address|home address|street address|mailing address|address)\b/i],
    ["academicQualifications", /\b(academic qualifications|educational qualifications|academic history)\b/i],
    ["school", /\b(current institution|school name|college name|university name|school|institution)\b/i],
    ["graduationYear", /\b(graduation year|year of graduation|expected graduation)\b/i],
    ["program", /\b(program of study|programme|degree program|course name|program)\b/i],
    ["languageQualifications", /\b(english qualification|english test|language test|language qualification)\b/i],
    ["activities", /\b(extracurricular activities|activities and experience|work experience|activities)\b/i]
  ];

  function describe(element) {
    const parts = [];
    if (element.labels) for (const label of element.labels) parts.push(label.textContent || "");
    if (element.id) {
      const label = document.querySelector('label[for="' + CSS.escape(element.id) + '"]');
      if (label) parts.push(label.textContent || "");
    }
    const wrappingLabel = element.closest("label");
    if (wrappingLabel) parts.push(wrappingLabel.textContent || "");
    parts.push(element.getAttribute("aria-label") || "");
    parts.push(element.getAttribute("placeholder") || "");
    parts.push(element.getAttribute("name") || "");
    parts.push(element.getAttribute("autocomplete") || "");
    return parts.join(" ").replace(/\s+/g, " ").trim();
  }

  function inspect() {
    matches.clear();
    const usedFields = new Set();
    const controls = Array.from(document.querySelectorAll("input, textarea, select"));
    const result = [];
    for (const element of controls) {
      const type = element.tagName === "SELECT"
        ? "select"
        : (element.getAttribute("type") || (element.tagName === "TEXTAREA" ? "textarea" : "text")).toLowerCase();
      if (element.disabled || element.readOnly || element.getAttribute("aria-hidden") === "true") continue;
      if (!["text", "email", "tel", "date", "textarea", "url", "number", "select"].includes(type)) continue;
      if (type === "select" && element.multiple) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2 || getComputedStyle(element).visibility === "hidden" || getComputedStyle(element).display === "none") continue;
      const label = describe(element);
      if (!label) continue;
      const rule = rules.find(([fieldId, pattern]) => !usedFields.has(fieldId) && pattern.test(label));
      if (!rule) continue;
      const [fieldId] = rule;
      usedFields.add(fieldId);
      const matchId = "m" + Math.random().toString(36).slice(2);
      matches.set(matchId, { element, fieldId });
      result.push({
        matchId,
        fieldId,
        fieldLabel: fieldId,
        controlLabel: label.slice(0, 180),
        type,
        currentValue: String(element.value || "").slice(0, 300),
        options: type === "select"
          ? Array.from(element.options)
              .filter((option) => !option.disabled)
              .map((option) => ({ value: String(option.value).slice(0, 200), label: String(option.textContent || "").trim().slice(0, 200) }))
              .slice(0, 100)
          : []
      });
    }
    return result;
  }

  function fill(selected) {
    const completed = [];
    for (const item of selected || []) {
      const match = matches.get(item.matchId);
      if (!match || typeof item.value !== "string") continue;
      const element = match.element;
      if (!element.isConnected || element.disabled || element.readOnly) continue;
      const type = element.tagName === "SELECT" ? "select" : (element.getAttribute("type") || "text").toLowerCase();
      if (type === "select" && !element.multiple) {
        const normalize = (value) => String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
        const option = Array.from(element.options).find((candidate) =>
          normalize(candidate.value) === normalize(item.value) ||
          normalize(candidate.textContent) === normalize(item.value)
        );
        if (!option || option.disabled) continue;
        element.value = option.value;
      } else {
        if (!["text", "email", "tel", "date", "url", "number"].includes(type) && element.tagName !== "TEXTAREA") continue;
        const prototype = element.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
        if (setter) setter.call(element, item.value);
        else element.value = item.value;
        element.dispatchEvent(new Event("input", { bubbles: true }));
      }
      element.dispatchEvent(new Event("change", { bubbles: true }));
      completed.push(match.fieldId);
    }
    return completed;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === "ADMITOS_INSPECT") {
      sendResponse({ matches: inspect(), pageTitle: document.title });
      return false;
    }
    if (message?.type === "ADMITOS_FILL") {
      sendResponse({ filled: fill(message.fields) });
      return false;
    }
    return false;
  });
})();

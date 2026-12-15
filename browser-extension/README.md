# AdmitOS Portal Bridge

A Chrome/Edge Manifest V3 extension that performs user-approved form filling on the active university portal.

## Install (desktop Chrome or Edge)

1. Sign in to AdmitOS at https://www.admitos.in in the same browser profile.
2. Download or clone the AdmitOS repository.
3. Open `chrome://extensions` (or `edge://extensions`) and enable Developer mode.
4. Choose **Load unpacked** and select the repository's `browser-extension` folder.
5. Open an application in AdmitOS Copilot and copy its application ID.
6. Open the verified HTTPS university application portal in another tab.
7. Open the AdmitOS Portal Bridge extension, paste the application ID, and choose **Find matching fields**.
8. Review every proposed mapping and value. Select only the fields you want filled, then choose **Fill selected fields**.
9. Review the university form yourself and complete any remaining steps on the university website.

## Safety boundaries

- The extension only runs after the student clicks its toolbar action.
- It fetches the authenticated handoff from AdmitOS and checks that the active tab matches the verified portal host or a subdomain of it.
- It fills visible text, email, telephone, date, URL, number, textarea, and single-select dropdown controls with clear label matches. Dropdowns are enabled only when the saved value exactly matches an available option.
- Uncertain mappings are unchecked by default. The student must select them explicitly.
- It never reads or fills passwords, OTPs, payment details, CAPTCHA, file uploads, hidden controls, checkboxes, or radio buttons.
- It never clicks submit, accepts declarations, pays fees, or bypasses login or security controls.
- It does not upload documents. Attach documents directly on the official university website.
- If a portal uses complex labels, embedded cross-origin frames, custom widgets, or non-standard controls, the extension may not detect fields. Fill those manually.

The extension is an assistive form-filling layer, not an admissions decision or a guarantee that the university portal will accept the data. The university's own validation and final submission controls remain authoritative.

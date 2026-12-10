(function () {
  "use strict";

  var form = document.getElementById("reset-form");
  var password = document.getElementById("reset-password");
  var confirm = document.getElementById("reset-confirm");
  var status = document.getElementById("reset-status");
  var invalid = document.getElementById("reset-invalid");
  var success = document.getElementById("reset-success");
  var submit = form && form.querySelector(".reset-submit");
  var token = "";
  try {
    token = new URLSearchParams(window.location.hash.replace(/^#/, "")).get("token") || "";
  } catch (error) {
    token = "";
  }

  function setStatus(text, isError) {
    status.textContent = text || "";
    status.hidden = !text;
    status.classList.toggle("is-error", !!isError);
  }

  function clearPasswords() {
    password.value = "";
    confirm.value = "";
  }

  function showInvalid() {
    clearPasswords();
    form.hidden = true;
    invalid.hidden = false;
    setStatus("", false);
  }

  function showSuccess() {
    clearPasswords();
    form.hidden = true;
    success.hidden = false;
    setStatus("", false);
    try {
      window.history.replaceState(null, "", window.location.pathname);
    } catch (error) {
      // The token remains in the address bar only when history is unavailable.
    }
  }

  async function csrfToken() {
    var response = await fetch("/api/csrf", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Accept": "application/json" }
    });
    var data = await response.json().catch(function () { return {}; });
    if (!response.ok || !data || typeof data.csrfToken !== "string" || !data.csrfToken) {
      throw new Error("Session verification is unavailable. Refresh and try again.");
    }
    return data.csrfToken;
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!form.reportValidity()) return;
    if (password.value !== confirm.value) {
      setStatus("The passwords do not match.", true);
      confirm.focus();
      return;
    }
    submit.disabled = true;
    setStatus("Updating your password…", false);
    try {
      var csrf = await csrfToken();
      var response = await fetch("/api/customer/password/reset", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: {
          "Accept": "application/json",
          "Content-Type": "application/json",
          "X-CSRF-Token": csrf
        },
        body: JSON.stringify({ token: token, password: password.value })
      });
      var data = await response.json().catch(function () { return {}; });
      if (!response.ok) {
        setStatus(data && typeof data.error === "string" ? data.error : "We could not update your password. Request a new link.", true);
        if (response.status === 400 && data && /reset link is invalid/i.test(data.error || "")) showInvalid();
        return;
      }
      showSuccess();
    } catch (error) {
      setStatus(error && error.message ? error.message : "We could not update your password. Please try again.", true);
    } finally {
      if (!form.hidden) submit.disabled = false;
    }
  });

  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) showInvalid();
  else {
    submit.disabled = false;
    password.focus();
  }
})();

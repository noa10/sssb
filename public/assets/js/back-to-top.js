(function () {
  "use strict";

  if (document.querySelector(".back-to-top")) return;

  var button = document.createElement("button");
  button.type = "button";
  button.className = "back-to-top";
  button.setAttribute("aria-label", "Back to top");
  button.title = "Back to top";
  button.innerHTML = '<svg class="od-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="back-to-top-label" aria-hidden="true">Top</span>';
  button.hidden = true;
  document.body.appendChild(button);

  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var visible = false;
  var ticking = false;
  var SCROLL_THRESHOLD = 360;

  function chatOverlayOpen() {
    var panel = document.querySelector(".chat-panel");
    return !!(panel && !panel.hidden);
  }

  function update() {
    var scrollTop = window.pageYOffset || document.documentElement.scrollTop || 0;
    var nextVisible = scrollTop > SCROLL_THRESHOLD && !chatOverlayOpen();
    if (nextVisible !== visible) {
      visible = nextVisible;
      button.hidden = !visible;
      button.classList.toggle("is-visible", visible);
    }
    ticking = false;
  }

  function requestUpdate() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  }

  button.addEventListener("click", function () {
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: reduceMotion ? "auto" : "smooth"
    });
    if (window.location.hash) {
      try {
        history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch (error) { /* Ignore history restrictions. */ }
    }
  });

  window.addEventListener("scroll", requestUpdate, { passive: true });
  window.addEventListener("resize", requestUpdate);
  document.addEventListener("click", function () {
    window.setTimeout(requestUpdate, 0);
  });
  window.addEventListener("keyup", function (event) {
    if (event.key === "Escape") requestUpdate();
  });

  if (window.MutationObserver) {
    var observer = new window.MutationObserver(requestUpdate);
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ["hidden", "class", "inert"] });
  }

  update();
})();

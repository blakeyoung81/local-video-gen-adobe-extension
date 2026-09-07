/* Minimal CSInterface shim for local development.
   For production, replace this with Adobe's official CSInterface.js from CEP-Resources. */
(function () {
  window.SystemPath = window.SystemPath || {
    EXTENSION: "extension"
  };

  function CSInterface() {}
  window.CSInterface = CSInterface;

  CSInterface.prototype.getSystemPath = function (pathType) {
    if (window.__adobe_cep__ && window.__adobe_cep__.getSystemPath) {
      return window.__adobe_cep__.getSystemPath(pathType);
    }
    if (pathType === window.SystemPath.EXTENSION && window.location.protocol === "file:") {
      return decodeURIComponent(window.location.pathname.replace(/\/[^\/]*$/, ""));
    }
    return "";
  };

  CSInterface.prototype.evalScript = function (script, callback) {
    if (!window.__adobe_cep__ || !window.__adobe_cep__.evalScript) {
      var msg = "Not running inside an Adobe CEP host. Open this panel from Premiere Pro.";
      if (callback) callback(JSON.stringify({ ok: false, error: msg }));
      return;
    }
    window.__adobe_cep__.evalScript(script, callback || function () {});
  };
  window.CSInterface = window.CSInterface || CSInterface;
})();

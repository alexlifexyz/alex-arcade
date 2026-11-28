/* 页面级错误落到提示条。小红书容器不允许内联脚本，所以这段必须外置。 */
window.addEventListener("error", function (ev) {
  if (!ev || (ev.target && ev.target !== window)) return;
  var el = document.getElementById("lab-toast");
  if (!el) return;
  el.textContent = "页面出错：" + (ev.message || "脚本没有跑起来");
  el.classList.add("show");
});
window.addEventListener("unhandledrejection", function (ev) {
  var el = document.getElementById("lab-toast");
  if (!el) return;
  var reason = ev.reason && ev.reason.message ? ev.reason.message : "脚本没有跑起来";
  el.textContent = "页面出错：" + reason;
  el.classList.add("show");
});

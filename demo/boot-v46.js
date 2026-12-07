/* Console V4.6 · 首屏同步路由：带控制台 hash 时在视图解析前给 <html> 打标记，杜绝引导页闪屏 */
(function () {
  try {
    if (/^#console$/.test(location.hash || '')) {
      document.documentElement.classList.add('boot-console');
    }
  } catch (e) {}
})();
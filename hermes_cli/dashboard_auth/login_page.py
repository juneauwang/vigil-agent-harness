"""Server-rendered /login page.

No React dependency. OAuth-only pages are script-free; when a provider
supports username/password login, one small inline script POSTs JSON to
``/auth/password-login``. Listed providers come from the registry;
clicking an OAuth provider sends a GET to ``/auth/login?provider=<name>``.

Visual styling follows the Vigil operations console (``web/src/index.css``):
the ink/indigo/cyan palette, Inter + JetBrains Mono typography, rounded
cards and soft elevation. Fonts are served from ``/fonts/`` and the owl
mark from ``/assets/vigil-owl.png``; both paths are covered by the auth
gate's public-asset prefixes, so the page needs neither the React bundle
nor the injected session token.

Test-stable class names: the existing test suite extracts the
``class="provider-btn"`` anchor href to walk the OAuth flow. That
class name MUST NOT change without updating
``tests/hermes_cli/test_dashboard_auth_401_reauth.py``.
"""
from __future__ import annotations

import html
from string import Template

from hermes_cli.dashboard_auth import list_session_providers

# Inline minimal CSS. The dashboard's full skin lives in the React
# bundle, which we deliberately do NOT load here — the login page must
# not depend on the SPA build being present or on the injected session
# token.
#
# The large self-contained stylesheet keeps its CSS braces literal:
# ``string.Template`` only substitutes ``$name`` placeholders.
_LOGIN_HTML_TEMPLATE = Template("""\
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>登录 · Vigil</title>
<link rel="icon" type="image/png" href="assets/vigil-owl.png">
<style>
  @font-face {
    font-family: 'Inter';
    font-style: normal;
    font-weight: 400;
    font-display: swap;
    src: url('fonts/Inter-400.woff2') format('woff2');
  }
  @font-face {
    font-family: 'Inter';
    font-style: normal;
    font-weight: 500;
    font-display: swap;
    src: url('fonts/Inter-500.woff2') format('woff2');
  }
  @font-face {
    font-family: 'Inter';
    font-style: normal;
    font-weight: 600;
    font-display: swap;
    src: url('fonts/Inter-600.woff2') format('woff2');
  }
  @font-face {
    font-family: 'Inter';
    font-style: normal;
    font-weight: 700;
    font-display: swap;
    src: url('fonts/Inter-700.woff2') format('woff2');
  }
  @font-face {
    font-family: 'JetBrains Mono';
    font-style: normal;
    font-weight: 400;
    font-display: swap;
    src: url('fonts/JetBrainsMono-400.woff2') format('woff2');
  }
  @font-face {
    font-family: 'JetBrains Mono';
    font-style: normal;
    font-weight: 500;
    font-display: swap;
    src: url('fonts/JetBrainsMono-500.woff2') format('woff2');
  }

  :root {
    color-scheme: light;
    --bg: #f4f6fb;
    --card: #ffffff;
    --card-soft: #fbfcff;
    --text: #101828;
    --text-2: #344054;
    --muted: #667085;
    --muted-2: #98a2b3;
    --border: #e4e9f2;
    --border-strong: #d5dce9;
    --primary: #4f46e5;
    --primary-strong: #4338ca;
    --error: #f04438;
    --shadow: 0 32px 80px -32px rgba(16, 24, 40, 0.38), 0 2px 8px rgba(16, 24, 40, 0.04);
  }

  *, *::before, *::after { box-sizing: border-box; }

  html, body { height: 100%; }

  body {
    margin: 0;
    min-height: 100vh;
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: clamp(16px, 4vw, 48px);
    color: var(--text);
    font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans SC', sans-serif;
    font-size: 16px;
    line-height: 1.5;
    background:
      radial-gradient(900px 480px at 8% 0%, rgba(79, 70, 229, 0.10), transparent 65%),
      radial-gradient(760px 480px at 96% 100%, rgba(6, 182, 212, 0.10), transparent 62%),
      var(--bg);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  .login-card {
    width: min(100%, 430px);
    padding: clamp(26px, 5vw, 38px);
    border: 1px solid var(--border);
    border-radius: 24px;
    background: var(--card);
    box-shadow: var(--shadow);
    animation: rise 0.55s ease-out both;
  }

  @keyframes rise {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .brand-lockup {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 30px;
  }
  .brand-mark {
    width: 46px;
    height: 46px;
    flex: none;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 14px;
    background: #fff;
    box-shadow: 0 12px 28px -18px rgba(16, 24, 40, 0.45);
  }
  .brand-mark img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .brand-name {
    display: block;
    color: var(--text);
    font-size: 1.4rem;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.04em;
  }
  .brand-kicker {
    display: block;
    margin-top: 5px;
    color: var(--muted-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 9px;
    font-weight: 500;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }

  .login-card h1 {
    margin: 0 0 24px;
    color: var(--text);
    font-size: clamp(1.7rem, 4vw, 2rem);
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: -0.045em;
  }

  .provider-list { display: grid; gap: 12px; }

  .provider-btn {
    display: flex;
    width: 100%;
    min-height: 46px;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 0 16px;
    border: 1px solid transparent;
    border-radius: 12px;
    background: linear-gradient(135deg, #4f46e5 0%, #4338ca 100%);
    color: #fff;
    font-family: 'Inter', system-ui, sans-serif;
    font-size: 0.84rem;
    font-weight: 600;
    letter-spacing: 0.01em;
    text-align: center;
    text-decoration: none;
    cursor: pointer;
    box-shadow:
      0 10px 24px -12px rgba(79, 70, 229, 0.62),
      inset 0 1px 0 rgba(255, 255, 255, 0.18);
    transition: transform 0.15s ease, box-shadow 0.15s ease, filter 0.15s ease;
  }
  .provider-btn:hover {
    filter: brightness(1.05);
    box-shadow:
      0 14px 28px -14px rgba(79, 70, 229, 0.72),
      inset 0 1px 0 rgba(255, 255, 255, 0.2);
    transform: translateY(-1px);
  }
  .provider-btn:active { filter: brightness(0.97); transform: translateY(0); }
  .provider-btn:focus-visible {
    outline: none;
    box-shadow:
      0 0 0 4px rgba(79, 70, 229, 0.20),
      0 10px 24px -12px rgba(79, 70, 229, 0.62);
  }
  .provider-btn:disabled { cursor: progress; opacity: 0.64; transform: none; }
  a.provider-btn::after {
    content: "→";
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 0.9em;
    opacity: 0.72;
  }

  .provider-form {
    display: grid;
    gap: 14px;
    padding: 18px;
    border: 1px solid var(--border);
    border-radius: 16px;
    background: linear-gradient(180deg, var(--card-soft) 0%, #fff 100%);
    text-align: left;
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.9);
  }
  .form-title {
    color: var(--muted);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.01em;
  }
  .field { display: grid; gap: 6px; }
  .field-label { color: var(--text-2); font-size: 12px; font-weight: 600; }
  .field-input {
    display: block;
    width: 100%;
    height: 44px;
    padding: 0 12px;
    border: 1px solid var(--border-strong);
    border-radius: 10px;
    background: #fff;
    color: var(--text);
    font: inherit;
    font-size: 13px;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }
  .field-input::placeholder { color: var(--muted-2); }
  .field-input:hover { border-color: color-mix(in srgb, var(--primary) 30%, var(--border-strong)); }
  .field-input:focus-visible {
    outline: none;
    border-color: var(--primary);
    box-shadow: 0 0 0 4px rgba(79, 70, 229, 0.12);
  }
  .form-error { color: var(--error); font-size: 12px; line-height: 1.5; }
  .provider-form .provider-btn { margin-top: 2px; }

  ::selection { background: var(--primary); color: #fff; }

  @media (max-width: 560px) {
    body { padding: 12px; }
    .login-card { border-radius: 20px; }
  }

  @media (prefers-reduced-motion: reduce) {
    .login-card { animation: none; }
    .provider-btn { transition: none; }
  }
</style>
</head>
<body>
<main class="login-card">
  <div class="brand-lockup">
    <span class="brand-mark"><img src="assets/vigil-owl.png" alt=""></span>
    <span>
      <span class="brand-name">Vigil</span>
      <span class="brand-kicker">Operations console</span>
    </span>
  </div>
  <h1 id="login-title">登录</h1>
  <div class="provider-list">
$provider_buttons
  </div>
</main>
$password_script
</body>
</html>
""")

_EMPTY_HTML = """\
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>登录暂不可用 · Vigil</title>
<link rel="icon" type="image/png" href="assets/vigil-owl.png">
<style>
  @font-face {
    font-family: 'Inter';
    font-style: normal;
    font-weight: 400;
    font-display: swap;
    src: url('fonts/Inter-400.woff2') format('woff2');
  }
  @font-face {
    font-family: 'Inter';
    font-style: normal;
    font-weight: 600;
    font-display: swap;
    src: url('fonts/Inter-600.woff2') format('woff2');
  }
  @font-face {
    font-family: 'JetBrains Mono';
    font-style: normal;
    font-weight: 500;
    font-display: swap;
    src: url('fonts/JetBrainsMono-500.woff2') format('woff2');
  }

  :root {
    color-scheme: light;
    --bg: #f4f6fb;
    --card: #ffffff;
    --text: #101828;
    --text-2: #344054;
    --muted: #667085;
    --muted-2: #98a2b3;
    --border: #e4e9f2;
    --primary: #4f46e5;
    --primary-strong: #4338ca;
    --primary-soft: #eef2ff;
    --error: #b42318;
    --shadow: 0 32px 80px -32px rgba(16, 24, 40, 0.38), 0 2px 8px rgba(16, 24, 40, 0.04);
  }

  *, *::before, *::after { box-sizing: border-box; }

  html, body { height: 100%; }

  body {
    margin: 0;
    min-height: 100vh;
    min-height: 100dvh;
    display: grid;
    place-items: center;
    padding: clamp(16px, 4vw, 48px);
    color: var(--text);
    font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans SC', sans-serif;
    font-size: 16px;
    line-height: 1.5;
    background:
      radial-gradient(900px 480px at 8% 0%, rgba(79, 70, 229, 0.10), transparent 65%),
      radial-gradient(760px 480px at 96% 100%, rgba(6, 182, 212, 0.10), transparent 62%),
      var(--bg);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  .empty-shell { width: min(100%, 540px); animation: rise 0.55s ease-out both; }

  @keyframes rise {
    from { opacity: 0; transform: translateY(10px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .empty-brand {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 12px;
    margin-bottom: 22px;
  }
  .brand-mark {
    width: 44px;
    height: 44px;
    flex: none;
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 13px;
    background: #fff;
    box-shadow: 0 12px 28px -16px rgba(16, 24, 40, 0.4);
  }
  .brand-mark img { display: block; width: 100%; height: 100%; object-fit: cover; }
  .brand-name {
    display: block;
    color: var(--text);
    font-size: 1.35rem;
    font-weight: 600;
    line-height: 1;
    letter-spacing: -0.04em;
  }
  .brand-kicker {
    display: block;
    margin-top: 5px;
    color: var(--muted-2);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 9px;
    font-weight: 500;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }

  .empty-card {
    padding: clamp(26px, 5vw, 36px);
    border: 1px solid var(--border);
    border-radius: 22px;
    background: var(--card);
    box-shadow: var(--shadow);
  }
  .empty-eyebrow {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    color: var(--error);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 9.5px;
    font-weight: 500;
    letter-spacing: 0.16em;
    text-transform: uppercase;
  }
  .empty-eyebrow::before {
    content: "";
    width: 18px;
    height: 1px;
    background: currentColor;
    opacity: 0.5;
  }
  h1 {
    margin: 14px 0 0;
    color: var(--text);
    font-size: clamp(1.6rem, 4vw, 2rem);
    font-weight: 600;
    line-height: 1.2;
    letter-spacing: -0.045em;
  }
  .empty-desc {
    margin: 12px 0 0;
    color: var(--muted);
    font-size: 0.88rem;
    line-height: 1.75;
  }
  .empty-hint {
    margin-top: 22px;
    padding: 14px 16px;
    border: 1px solid color-mix(in srgb, var(--primary) 16%, var(--border));
    border-radius: 14px;
    background: var(--primary-soft);
    color: var(--text-2);
    font-size: 0.8rem;
    line-height: 1.75;
  }
  code {
    padding: 2px 6px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    color: var(--primary-strong);
    font-family: 'JetBrains Mono', ui-monospace, monospace;
    font-size: 0.9em;
  }

  @media (prefers-reduced-motion: reduce) {
    .empty-shell { animation: none; }
  }
</style>
</head>
<body>
<main class="empty-shell">
  <div class="empty-brand">
    <span class="brand-mark"><img src="assets/vigil-owl.png" alt=""></span>
    <span>
      <span class="brand-name">Vigil</span>
      <span class="brand-kicker">Operations console</span>
    </span>
  </div>
  <section class="empty-card" aria-labelledby="empty-title">
    <div class="empty-eyebrow">Auth unavailable</div>
    <h1 id="empty-title">登录暂不可用</h1>
    <p class="empty-desc">当前没有已注册的身份来源，控制台拒绝在公共网络上提供无认证访问。</p>
    <div class="empty-hint">
      请启用一个 dashboard auth 插件（例如 <code>basic</code>），或仅绑定到 <code>127.0.0.1</code> 并通过 SSH / Tailscale 访问。
    </div>
  </section>
</main>
</body>
</html>
"""


# Inline script that wires every password provider form to POST JSON to
# ``/auth/password-login`` and navigate on success. Emitted ONLY when at
# least one ``supports_password`` provider is listed (OAuth-only login
# pages stay script-free, preserving the no-JS contract for that case).
#
# Plain string (NOT run through ``str.format``), so braces are literal —
# do not double them. A single delegated submit handler covers all forms;
# the provider name is read from the form's ``data-provider`` attribute.
_PASSWORD_FORM_SCRIPT = """\
<script>
(function () {
  function handle(form) {
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var err = form.querySelector('.form-error');
      var btn = form.querySelector('button[type=submit]');
      if (err) { err.hidden = true; err.textContent = ''; }
      if (btn) { btn.disabled = true; }
      var body = {
        provider: form.getAttribute('data-provider') || '',
        username: (form.querySelector('input[name=username]') || {}).value || '',
        password: (form.querySelector('input[name=password]') || {}).value || '',
        next: (form.querySelector('input[name=next]') || {}).value || ''
      };
      fetch('/auth/password-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        credentials: 'same-origin'
      }).then(function (resp) {
        if (resp.ok) {
          return resp.json().then(function (data) {
            window.location.assign((data && data.next) || '/');
          });
        }
        var msg = resp.status === 429
          ? '尝试次数过多，请稍后再试。'
          : (resp.status === 401 ? '用户名或密码错误。'
                                 : '登录失败，请重试。');
        if (err) { err.textContent = msg; err.hidden = false; }
        if (btn) { btn.disabled = false; }
      }).catch(function () {
        if (err) { err.textContent = '网络错误，请重试。'; err.hidden = false; }
        if (btn) { btn.disabled = false; }
      });
    });
  }
  var forms = document.querySelectorAll('form.provider-form');
  for (var i = 0; i < forms.length; i++) { handle(forms[i]); }
})();
</script>
"""


def render_login_html(*, next_path: str = "") -> str:
    """Return the full HTML for ``GET /login``.

    ``next_path`` — when set, the post-login landing path the user
    originally requested. Threaded into each provider button's ``href``
    as a ``next=`` query parameter so the OAuth round trip carries it
    end-to-end. The caller (``routes.login_page``) is responsible for
    validating ``next_path`` against the same-origin rules before we
    emit it; we still HTML-escape it as defence in depth.
    """
    providers = list_session_providers()
    if not providers:
        return _EMPTY_HTML

    if next_path:
        # URL-encode then HTML-escape. The URL-encode step matches the
        # gate's ``_safe_next_target`` output shape (also URL-encoded),
        # so a value that round-tripped from /login?next=... back into
        # the button href is byte-identical.
        from urllib.parse import quote
        next_qs = f"&next={html.escape(quote(next_path, safe=''), quote=True)}"
    else:
        next_qs = ""

    buttons = []
    needs_password_script = False
    for p in providers:
        if getattr(p, "supports_password", False):
            needs_password_script = True
            buttons.append(_render_password_form(p, next_path))
        else:
            buttons.append(
                f'      <a class="provider-btn" '
                f'href="/auth/login?provider={html.escape(p.name, quote=True)}{next_qs}">'
                f'使用 {html.escape(p.display_name)} 登录</a>'
            )
    script = _PASSWORD_FORM_SCRIPT if needs_password_script else ""
    return _LOGIN_HTML_TEMPLATE.substitute(
        provider_buttons="\n".join(buttons),
        password_script=script,
    )


def _render_password_form(provider, next_path: str) -> str:
    """Render a username/password form for a ``supports_password`` provider.

    The form is wired by :data:`_PASSWORD_FORM_SCRIPT` (a single delegated
    submit handler) to POST JSON to ``/auth/password-login`` and navigate
    on success. ``next_path`` is carried in a hidden field; it has already
    been validated same-origin by the caller and is HTML-escaped here as
    defence in depth. The provider ``name`` is emitted in a ``data-``
    attribute (not a hidden input) so the script reads it without trusting
    form-field ordering.
    """
    pname = html.escape(provider.name, quote=True)
    plabel = html.escape(provider.display_name)
    safe_next = html.escape(next_path, quote=True) if next_path else ""
    return (
        f'      <form class="provider-form" data-provider="{pname}" '
        f'autocomplete="on">\n'
        f'        <div class="form-title">{plabel}</div>\n'
        f'        <input type="hidden" name="next" value="{safe_next}">\n'
        f'        <label class="field">\n'
        f'          <span class="field-label">用户名</span>\n'
        f'          <input class="field-input" type="text" name="username" '
        f'placeholder="输入用户名" autocomplete="username" autocapitalize="none" '
        f'autocorrect="off" spellcheck="false" required>\n'
        f'        </label>\n'
        f'        <label class="field">\n'
        f'          <span class="field-label">密码</span>\n'
        f'          <input class="field-input" type="password" name="password" '
        f'placeholder="输入密码" autocomplete="current-password" required>\n'
        f'        </label>\n'
        f'        <div class="form-error" role="alert" hidden></div>\n'
        f'        <button class="provider-btn" type="submit">登录</button>\n'
        f'      </form>'
    )

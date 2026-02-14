function resetPasswordPage(_req, res) {
  const supabaseUrl = process.env.SUPABASE_URL || "";
  const supabaseAnonKey = process.env.SUPABASE_ANON_KEY || "";

  res.send(`<!DOCTYPE html>
<html><head><title>Reset Password — Any Video Downloader</title>
<style>
*{box-sizing:border-box}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;background:#0f172a;color:#e2e8f0;display:flex;justify-content:center;align-items:center;height:100vh;margin:0}
.c{text-align:center;width:100%;max-width:400px;padding:0 16px}
.h{font-size:22px;font-weight:700;margin-bottom:8px;color:#f8fafc}
.sub{color:#94a3b8;font-size:13px;margin-bottom:24px}
.form{display:flex;flex-direction:column;gap:12px}
input{padding:10px 14px;border:1px solid #334155;border-radius:8px;background:#1e293b;color:#e2e8f0;font-size:14px;outline:none}
input:focus{border-color:#3b82f6}
input::placeholder{color:#475569}
.btn{padding:10px 20px;border:none;border-radius:8px;font-size:14px;font-weight:600;cursor:pointer;background:linear-gradient(135deg,#3b82f6,#2563eb);color:#fff}
.btn:hover{opacity:.9}
.btn:disabled{opacity:.5;cursor:not-allowed}
.msg{margin-top:12px;padding:8px 12px;border-radius:6px;font-size:13px}
.err{background:#7f1d1d33;color:#fca5a5;border:1px solid #7f1d1d}
.ok{background:#14532d33;color:#86efac;border:1px solid #14532d}
.hide{display:none}
</style>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"></script>
</head>
<body>
<div class="c">
  <h1 class="h">Set New Password</h1>
  <p class="sub">Enter your new password below.</p>

  <div id="form-wrap" class="form">
    <input id="pw" type="password" placeholder="New password (min 6 characters)" minlength="6" required />
    <button id="btn" class="btn" onclick="doReset()">Update Password</button>
  </div>

  <div id="msg" class="msg hide"></div>
  <div id="done" class="hide" style="margin-top:24px">
    <p style="color:#86efac;font-size:15px;font-weight:600">Password updated!</p>
    <p class="sub">You can close this tab and go back to the extension to log in.</p>
  </div>
</div>

<script>
var supabaseUrl = "${supabaseUrl}";
var supabaseKey = "${supabaseAnonKey}";
var client = null;

(function init() {
  if (!supabaseUrl || !supabaseKey) {
    showError("Server not configured. Please contact support.");
    return;
  }

  client = supabase.createClient(supabaseUrl, supabaseKey);

  var hash = window.location.hash;
  if (!hash || !hash.includes("access_token")) {
    // Check for error in hash
    if (hash && hash.includes("error")) {
      var params = new URLSearchParams(hash.substring(1));
      var desc = params.get("error_description") || "Link is invalid or expired.";
      showError(decodeURIComponent(desc.replace(/\\+/g, " ")) + " Please request a new password reset from the extension.");
      document.getElementById("form-wrap").classList.add("hide");
      return;
    }
    showError("No recovery token found. Please request a password reset from the extension.");
    document.getElementById("form-wrap").classList.add("hide");
    return;
  }

  // Set the session from the hash tokens
  var params = new URLSearchParams(hash.substring(1));
  var accessToken = params.get("access_token");
  var refreshToken = params.get("refresh_token");

  if (accessToken && refreshToken) {
    client.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      .then(function(result) {
        if (result.error) {
          showError("Recovery link expired or invalid. Please request a new reset.");
          document.getElementById("form-wrap").classList.add("hide");
        }
        // Clean hash from URL
        window.history.replaceState(null, "", window.location.pathname);
      });
  }
})();

function doReset() {
  var pw = document.getElementById("pw").value;
  if (pw.length < 6) {
    showError("Password must be at least 6 characters.");
    return;
  }

  var btn = document.getElementById("btn");
  btn.disabled = true;
  btn.textContent = "Updating...";
  hideMsg();

  client.auth.updateUser({ password: pw })
    .then(function(result) {
      if (result.error) {
        showError(result.error.message || "Failed to update password.");
        btn.disabled = false;
        btn.textContent = "Update Password";
      } else {
        document.getElementById("form-wrap").classList.add("hide");
        document.getElementById("done").classList.remove("hide");
      }
    })
    .catch(function(err) {
      showError(err.message || "Something went wrong.");
      btn.disabled = false;
      btn.textContent = "Update Password";
    });
}

// Allow Enter key
document.getElementById("pw").addEventListener("keydown", function(e) {
  if (e.key === "Enter") doReset();
});

function showError(text) {
  var m = document.getElementById("msg");
  m.className = "msg err";
  m.textContent = text;
}
function hideMsg() {
  document.getElementById("msg").className = "msg hide";
}
</script>
</body></html>`);
}

module.exports = { resetPasswordPage };

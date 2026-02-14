function paymentSuccess(_req, res) {
  res.send(`<!DOCTYPE html>
<html><head><title>Payment Successful</title>
<style>body{font-family:-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;display:flex;justify-content:center;align-items:center;height:100vh;margin:0}
.c{text-align:center}.t{color:#22c55e;font-size:48px;margin-bottom:16px}.h{font-size:24px;margin-bottom:8px}.p{color:#94a3b8}</style></head>
<body><div class="c"><div class="t">&#10003;</div><h1 class="h">Payment Successful!</h1>
<p class="p">Your Pro subscription is now active.<br>You can close this tab and return to the extension.</p></div></body></html>`);
}

function paymentCancel(_req, res) {
  res.send(`<!DOCTYPE html>
<html><head><title>Payment Canceled</title>
<style>body{font-family:-apple-system,sans-serif;background:#0f172a;color:#e2e8f0;display:flex;justify-content:center;align-items:center;height:100vh;margin:0}
.c{text-align:center}.t{color:#f59e0b;font-size:48px;margin-bottom:16px}.h{font-size:24px;margin-bottom:8px}.p{color:#94a3b8}</style></head>
<body><div class="c"><div class="t">&#8635;</div><h1 class="h">Payment Canceled</h1>
<p class="p">No charges were made.<br>You can close this tab and return to the extension.</p></div></body></html>`);
}

module.exports = { paymentSuccess, paymentCancel };

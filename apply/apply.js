/* app.morepartiesdc.com/apply/ — the Apply desk (town hall #38). Juice only: every call goes through
   apply_desk_list / apply_desk_decide (backend/101_apply_desk.sql), which refuse any other login.
   Sign-in is the app's own email code. The publishable key is public by design. */
(function () {
  "use strict";
  var URL = "https://coekikwjxjkgkxecnokg.supabase.co", KEY = "sb_publishable_n5nz47HOxrRhFOZhvuzX8A_hm5fvL0W";
  var SK = "mpdc-apply-session";
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function load() { try { return JSON.parse(localStorage.getItem(SK) || "null"); } catch (e) { return null; } }
  function save(s) { try { if (s) localStorage.setItem(SK, JSON.stringify(s)); else localStorage.removeItem(SK); } catch (e) {} }
  var sess = load();

  function call(path, body, auth) {
    var h = { "Content-Type": "application/json", "apikey": KEY };
    if (auth) h["Authorization"] = "Bearer " + auth;
    return fetch(URL + path, { method: "POST", headers: h, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); });
  }
  function keep(j) {
    sess = { access_token: j.access_token, refresh_token: j.refresh_token,
             expires_at: Math.floor(Date.now() / 1000) + (j.expires_in || 3600) };
    save(sess);
  }
  function token() {
    if (!sess) return Promise.resolve(null);
    if (sess.expires_at - 60 > Date.now() / 1000) return Promise.resolve(sess.access_token);
    return call("/auth/v1/token?grant_type=refresh_token", { refresh_token: sess.refresh_token }).then(function (r) {
      if (!r.ok || !r.j.access_token) { sess = null; save(null); return null; }
      keep(r.j); return sess.access_token;
    });
  }
  function rpc(name, args) {
    return token().then(function (t) {
      if (!t) { show("signin"); return null; }
      return call("/rest/v1/rpc/" + name, args, t).then(function (r) {
        if (r.status === 401) { sess = null; save(null); show("signin"); return null; }
        if (!r.ok) throw new Error((r.j && r.j.message) || ("Error " + r.status));
        return r.j;
      });
    });
  }
  function show(which) { $("signin").hidden = which !== "signin"; $("desk").hidden = which !== "desk"; }
  function when(t) { return t ? new Date(t).toLocaleString([], { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }) : ""; }

  function card(i, open) {
    var test = i.test_ok ? '<span class="pass">Test passed.</span> ' : '<span class="fail">Test failed.</span> ';
    var h = '<div class="card"><h3>#' + i.id + " " + esc(i.title) + "</h3>" +
      '<p><span class="tag">' + (i.kind === "sql" ? "Database" : "Web deploy") + '</span><span class="tag">' + esc(i.from_project) + "</span></p>" +
      "<p>" + esc(i.why) + "</p>" +
      '<p class="dim">' + test + esc(i.test_summary) + "</p>" +
      '<p class="dim">Check after: ' + esc(i.check_text) + "</p>";
    if (open && i.status === "waiting") {
      h += i.test_ok
        ? '<div class="row"><button class="go" data-id="' + i.id + '" data-yes="1">Approve</button><button class="no" data-id="' + i.id + '" data-yes="0">Decline</button></div>'
        : '<div class="row"><button class="no" data-id="' + i.id + '" data-yes="0">Decline</button></div>';
    } else if (i.status === "approved" || i.status === "running") {
      h += '<p class="dim">Approved ' + when(i.decided_at) + ". " + (i.status === "running" ? "Running now." : "Runs within about 2 minutes.") + "</p>";
    } else {
      var res = i.status === "declined" ? "Declined " + when(i.decided_at) + "."
        : '<span class="' + (i.result_ok ? "pass" : "fail") + '">' + (i.result_ok ? "Done" : "Failed") + "</span> " + when(i.ran_at) + ". " + esc(i.result);
      h += '<p class="dim">' + res + "</p>";
    }
    return h + "</div>";
  }

  function refresh() {
    $("err").textContent = "";
    return rpc("apply_desk_list", {}).then(function (rows) {
      if (!rows) return;
      show("desk");
      var open = rows.filter(function (i) { return ["waiting", "approved", "running"].indexOf(i.status) >= 0; });
      var past = rows.filter(function (i) { return open.indexOf(i) < 0; });
      $("waiting").innerHTML = open.length ? open.map(function (i) { return card(i, true); }).join("") : '<p class="dim">Nothing waiting.</p>';
      $("done").innerHTML = past.length ? past.map(function (i) { return card(i, false); }).join("") : '<p class="dim">Nothing yet.</p>';
    }).catch(function (e) {
      $("err").textContent = /Juice only/.test(e.message) ? "This desk is for Juice's account only." : e.message;
    });
  }

  document.addEventListener("click", function (ev) {
    var b = ev.target.closest && ev.target.closest("button[data-id]");
    if (!b || b.disabled) return;
    b.disabled = true;
    rpc("apply_desk_decide", { p_id: Number(b.getAttribute("data-id")), p_approve: b.getAttribute("data-yes") === "1" })
      .then(refresh).catch(function (e) { $("err").textContent = e.message; b.disabled = false; });
  });
  $("send").onclick = function () {
    $("serr").textContent = "";
    var em = $("email").value.trim();
    if (!/^\S+@\S+\.\S+$/.test(em)) { $("serr").textContent = "Enter your email."; return; }
    call("/auth/v1/otp", { email: em, create_user: false }).then(function (r) {
      if (!r.ok) { $("serr").textContent = (r.j && (r.j.msg || r.j.message)) || "Could not send the code."; return; }
      $("codebox").hidden = false; $("code").focus();
    });
  };
  $("verify").onclick = function () {
    $("serr").textContent = "";
    call("/auth/v1/verify", { email: $("email").value.trim(), token: $("code").value.trim(), type: "email" }).then(function (r) {
      if (!r.ok || !r.j.access_token) { $("serr").textContent = (r.j && (r.j.msg || r.j.message)) || "That code did not work."; return; }
      keep(r.j); refresh();
    });
  };
  $("out").onclick = function (e) { e.preventDefault(); sess = null; save(null); show("signin"); };
  if (sess) refresh(); else show("signin");
  setInterval(function () { if (!document.hidden && sess) refresh(); }, 30000);
})();

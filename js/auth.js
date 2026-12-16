(function(){
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  /* ---------- Modular Auth Gateway (Credentials active; OAuth platforms extensible) ---------- */
  let memToken = null;
  let currentUser = null;
  let maxBuildings = 3;
  let buildings = [];
  let activeBuildingId = null;

  const AuthGateway = {
    activeProvider: "credentials",
    async fetchJson(url, opts = {}){
      const headers = { ...(opts.headers || {}) };
      if(opts.body && !headers["Content-Type"]){
        headers["Content-Type"] = "application/json";
      }
      if(memToken){
        headers["Authorization"] = `Bearer ${memToken}`;
      }
      const res = await fetch(url, { ...opts, headers });
      let data = {};
      try{
        data = await res.json();
      }catch{
        data = {};
      }
      if(res.status === 401 && memToken){
        handleSessionExpired(data.error || "Session expired. Please sign in again.");
      }
      if(!res.ok){
        const err = new Error(data.error || `Request failed (${res.status})`);
        err.status = res.status;
        throw err;
      }
      return data;
    },
    getStatus(){
      return this.fetchJson("/api/auth/status");
    },
    loginWithCredentials(username, password){
      return this.fetchJson("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
    },
    setupAdmin(username, password){
      return this.fetchJson("/api/auth/setup-admin", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
    },
    changePassword(currentPassword, newPassword){
      return this.fetchJson("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword })
      });
    },
    // Future external platform adapters (Google, Microsoft, etc.) can register here
    registerPlatformProvider(_id, _handler){
      // Hook point for future OAuth/platform login integration
    },
    clearSession(){
      memToken = null;
      currentUser = null;
      buildings = [];
      activeBuildingId = null;
    }
  };

  window.AuthGateway = AuthGateway;

  function showVaultToast(msg, isErr = false){
    const el = $("vaultToast");
    if(!el) return;
    el.textContent = msg;
    el.className = isErr ? "toast fail" : "toast ok";
    clearTimeout(showVaultToast._t);
    showVaultToast._t = setTimeout(() => {
      el.textContent = "";
      el.className = "toast";
    }, 4000);
  }

  function showAuthMsg(msg, isErr = true){
    const el = $("authMsg");
    if(!el) return;
    el.textContent = msg;
    el.className = isErr ? "auth-msg fail" : "auth-msg ok";
    el.hidden = !msg;
  }

  /* ---------- Building Snapshot Helpers (Excludes Non-Building Footing) ---------- */
  function collectBuildingSnapshot(){
    return {
      seismic: window.SeismicCalc ? window.SeismicCalc.getState() : {},
      column: window.ColumnCalc ? window.ColumnCalc.getState() : {},
      foundation: window.FoundationCalc ? window.FoundationCalc.getState() : {},
      wind: window.WindCalc ? window.WindCalc.getState() : {}
    };
  }

  function applyBuildingSnapshot(data){
    if(!data || typeof data !== "object") return;
    if(window.SeismicCalc && data.seismic) window.SeismicCalc.setState(data.seismic);
    if(window.ColumnCalc && data.column) window.ColumnCalc.setState(data.column);
    if(window.FoundationCalc && data.foundation) window.FoundationCalc.setState(data.foundation);
    if(window.WindCalc && data.wind) window.WindCalc.setState(data.wind);
  }

  function resetAllCalculators(){
    if(window.SeismicCalc) window.SeismicCalc.resetState();
    if(window.ColumnCalc) window.ColumnCalc.resetState();
    if(window.FoundationCalc) window.FoundationCalc.resetState();
    if(window.WindCalc) window.WindCalc.resetState();
    if($("vaultBuildingName")) $("vaultBuildingName").value = "";
    if($("vaultBuildingLocation")) $("vaultBuildingLocation").value = "";
  }

  function inferBuildingLocation(){
    const s = window.SeismicCalc ? window.SeismicCalc.getState() : null;
    if(s && s.district) return s.district;
    return "";
  }

  function formatShortDate(iso){
    if(!iso) return "";
    const d = new Date(iso);
    if(Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
    return d.toISOString().slice(0, 10);
  }

  /* ---------- Render Building Slots (Max 3 Per User) ---------- */
  function renderBuildingVault(){
    const slotBadge = $("vaultQuotaBadge");
    if(slotBadge){
      slotBadge.textContent = `${buildings.length} / ${maxBuildings} Buildings Saved`;
      slotBadge.className = `vault-quota ${buildings.length >= maxBuildings ? "full" : ""}`;
    }

    const saveBtn = $("vaultSaveBtn");
    const saveNewBtn = $("vaultSaveNewBtn");
    const delBtn = $("vaultDeleteBtn");
    const activeBld = buildings.find(b => b.id === activeBuildingId) || null;

    if(saveBtn){
      saveBtn.textContent = activeBld ? "Update Active Building" : "Save Building";
      saveBtn.disabled = !activeBld && buildings.length >= maxBuildings;
    }
    if(saveNewBtn){
      saveNewBtn.disabled = buildings.length >= maxBuildings;
      saveNewBtn.title = buildings.length >= maxBuildings
        ? `Limit of ${maxBuildings} buildings reached. Update or delete an existing building.`
        : "Save current design as a new building slot";
    }
    if(delBtn){
      delBtn.hidden = !activeBld;
    }

    const container = $("vaultSlotsGrid");
    if(!container) return;

    const cards = [];
    for(let i = 0; i < maxBuildings; i++){
      const b = buildings[i];
      if(b){
        const isActive = b.id === activeBuildingId;
        const heightStr = b.data?.seismic?.H ? `H=${b.data.seismic.H}m` : "";
        const fdnType = b.data?.foundation?.activeFdnType ? String(b.data.foundation.activeFdnType).toUpperCase() : "";
        const metaParts = [b.location || "", heightStr, fdnType].filter(Boolean).join(" · ");
        cards.push(`
          <div class="bld-slot ${isActive ? "active" : ""}" data-bld-id="${esc(b.id)}">
            <div class="bld-slot-top">
              <span class="bld-slot-num">Building ${i + 1}</span>
              <span class="bld-slot-date">${esc(formatShortDate(b.updatedAt))}</span>
            </div>
            <div class="bld-slot-name">${esc(b.name)}</div>
            <div class="bld-slot-meta">${esc(metaParts || "Seismic · Column · Foundation · Wind")}</div>
            <div class="bld-slot-actions">
              <button type="button" class="iso-row-btn" data-bld-load="${esc(b.id)}">${isActive ? "Loaded" : "Load Building"}</button>
              <button type="button" class="iso-row-btn del" data-bld-del="${esc(b.id)}" title="Delete building">Delete</button>
            </div>
          </div>
        `);
      } else {
        cards.push(`
          <div class="bld-slot empty">
            <div class="bld-slot-top">
              <span class="bld-slot-num">Slot ${i + 1}</span>
              <span class="bld-slot-date">Available</span>
            </div>
            <div class="bld-slot-name">Empty Building Slot</div>
            <div class="bld-slot-meta">Enter a building name above and click Save to store this building's Seismic, Column, Foundation &amp; Wind data.</div>
          </div>
        `);
      }
    }
    container.innerHTML = cards.join("");

    container.querySelectorAll("[data-bld-load]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-bld-load");
        const found = buildings.find(b => b.id === id);
        if(!found) return;
        loadBuildingIntoWorkspace(found);
      });
    });

    container.querySelectorAll("[data-bld-del]").forEach(btn => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-bld-del");
        deleteBuildingById(id);
      });
    });
  }

  function loadBuildingIntoWorkspace(bld){
    activeBuildingId = bld.id;
    if($("vaultBuildingName")) $("vaultBuildingName").value = bld.name || "";
    if($("vaultBuildingLocation")) $("vaultBuildingLocation").value = bld.location || "";
    applyBuildingSnapshot(bld.data);
    renderBuildingVault();
    showVaultToast(`Loaded "${bld.name}".`);
  }

  async function refreshBuildings(autoLoadFirst = false){
    const res = await AuthGateway.fetchJson("/api/buildings");
    maxBuildings = res.maxBuildings || 3;
    buildings = Array.isArray(res.buildings) ? res.buildings : [];
    if(activeBuildingId && !buildings.some(b => b.id === activeBuildingId)){
      activeBuildingId = null;
    }
    if(autoLoadFirst && buildings.length > 0 && !activeBuildingId){
      loadBuildingIntoWorkspace(buildings[0]);
      return;
    }
    renderBuildingVault();
  }

  async function saveBuilding(forceNew = false){
    const rawName = ($("vaultBuildingName")?.value || "").trim();
    const projectFallback = ($("projectTitle")?.value || "").trim();
    const name = rawName || projectFallback;
    if(!name){
      showVaultToast("Please enter a Building Name before saving.", true);
      $("vaultBuildingName")?.focus();
      return;
    }
    const location = ($("vaultBuildingLocation")?.value || "").trim() || inferBuildingLocation();
    const payload = {
      name,
      location,
      data: collectBuildingSnapshot()
    };

    try{
      if(activeBuildingId && !forceNew){
        const res = await AuthGateway.fetchJson(`/api/buildings/${encodeURIComponent(activeBuildingId)}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        const idx = buildings.findIndex(b => b.id === activeBuildingId);
        if(idx !== -1) buildings[idx] = res.building;
        renderBuildingVault();
        showVaultToast(`Updated "${res.building.name}".`);
      } else {
        if(buildings.length >= maxBuildings){
          showVaultToast(`Maximum ${maxBuildings} buildings allowed per user. Update or delete an existing building.`, true);
          return;
        }
        const res = await AuthGateway.fetchJson("/api/buildings", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        activeBuildingId = res.building.id;
        buildings.unshift(res.building);
        if($("vaultBuildingName")) $("vaultBuildingName").value = res.building.name;
        if($("vaultBuildingLocation")) $("vaultBuildingLocation").value = res.building.location || "";
        renderBuildingVault();
        showVaultToast(`Saved "${res.building.name}" (${buildings.length}/${maxBuildings} slots used).`);
      }
    }catch(err){
      showVaultToast(err.message || "Could not save building.", true);
    }
  }

  async function deleteBuildingById(id){
    if(!id) return;
    try{
      const target = buildings.find(b => b.id === id);
      await AuthGateway.fetchJson(`/api/buildings/${encodeURIComponent(id)}`, { method: "DELETE" });
      buildings = buildings.filter(b => b.id !== id);
      if(activeBuildingId === id){
        activeBuildingId = null;
        resetAllCalculators();
      }
      renderBuildingVault();
      showVaultToast(`Deleted "${target?.name || "building"}".`);
    }catch(err){
      showVaultToast(err.message || "Could not delete building.", true);
    }
  }

  /* ---------- Admin User Management Modal ---------- */
  async function loadAdminUsers(){
    const tbody = $("adminUsersBody");
    if(!tbody) return;
    tbody.innerHTML = `<tr><td colspan="5">Loading users...</td></tr>`;
    try{
      const res = await AuthGateway.fetchJson("/api/admin/users");
      const list = Array.isArray(res.users) ? res.users : [];
      if(!list.length){
        tbody.innerHTML = `<tr><td colspan="5" class="admin-empty">No user accounts created yet. Create a username &amp; password above to share with a client or engineer.</td></tr>`;
        return;
      }
      tbody.innerHTML = list.map(u => `
        <tr>
          <td><b>${esc(u.username)}</b></td>
          <td>${esc(u.displayName)}</td>
          <td class="num">${u.buildingCount} / ${u.maxBuildings}</td>
          <td><span class="fdn-status-pill ${u.active ? "ok" : "fail"}">${u.active ? "Active" : "Disabled"}</span></td>
          <td>
            <div class="iso-row-btns">
              <button type="button" class="iso-row-btn" data-adm-reset="${esc(u.id)}" data-adm-uname="${esc(u.username)}">Reset PW</button>
              <button type="button" class="iso-row-btn" data-adm-toggle="${esc(u.id)}" data-adm-active="${u.active ? "1" : "0"}">${u.active ? "Disable" : "Enable"}</button>
              <button type="button" class="iso-row-btn del" data-adm-del="${esc(u.id)}" data-adm-uname="${esc(u.username)}">Delete</button>
            </div>
          </td>
        </tr>
      `).join("");

      tbody.querySelectorAll("[data-adm-toggle]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const uid = btn.getAttribute("data-adm-toggle");
          const curActive = btn.getAttribute("data-adm-active") === "1";
          try{
            await AuthGateway.fetchJson(`/api/admin/users/${encodeURIComponent(uid)}`, {
              method: "PATCH",
              body: JSON.stringify({ active: !curActive })
            });
            await loadAdminUsers();
          }catch(err){
            setAdminMsg(err.message, true);
          }
        });
      });

      tbody.querySelectorAll("[data-adm-reset]").forEach(btn => {
        btn.addEventListener("click", () => {
          const uid = btn.getAttribute("data-adm-reset");
          const uname = btn.getAttribute("data-adm-uname");
          if($("adminResetRow")) $("adminResetRow").hidden = false;
          if($("adminResetUserId")) $("adminResetUserId").value = uid;
          if($("adminResetUsernameLabel")) $("adminResetUsernameLabel").textContent = uname;
          if($("adminResetPassword")) $("adminResetPassword").value = "";
          $("adminResetPassword")?.focus();
        });
      });

      tbody.querySelectorAll("[data-adm-del]").forEach(btn => {
        btn.addEventListener("click", async () => {
          const uid = btn.getAttribute("data-adm-del");
          const uname = btn.getAttribute("data-adm-uname");
          try{
            await AuthGateway.fetchJson(`/api/admin/users/${encodeURIComponent(uid)}`, { method: "DELETE" });
            setAdminMsg(`Deleted user "${uname}" and their saved building data.`, false);
            await loadAdminUsers();
          }catch(err){
            setAdminMsg(err.message, true);
          }
        });
      });
    }catch(err){
      tbody.innerHTML = `<tr><td colspan="5">${esc(err.message)}</td></tr>`;
    }
  }

  function setAdminMsg(msg, isErr = false){
    const el = $("adminUsersMsg");
    if(!el) return;
    el.textContent = msg;
    el.className = isErr ? "auth-msg fail" : "auth-msg ok";
    el.hidden = !msg;
  }

  function openModal(id){
    const el = $(id);
    if(el) el.hidden = false;
  }

  function closeModal(id){
    const el = $(id);
    if(el) el.hidden = true;
  }

  /* ---------- Session Lifecycle & Gate Switching ---------- */
  function enterWorkspace(authResult){
    memToken = authResult.token;
    currentUser = authResult.user;
    maxBuildings = authResult.maxBuildings || 3;

    if($("authGate")) $("authGate").hidden = true;
    if($("appShell")) $("appShell").hidden = false;

    if($("navUserBadge")){
      $("navUserBadge").textContent = currentUser.role === "admin"
        ? `${currentUser.displayName} (@${currentUser.username} · Admin)`
        : `${currentUser.displayName} (@${currentUser.username})`;
    }
    if($("navAdminBtn")){
      $("navAdminBtn").hidden = currentUser.role !== "admin";
    }

    resetAllCalculators();
    refreshBuildings(true).catch(err => showVaultToast(err.message, true));
  }

  function handleSessionExpired(reason){
    AuthGateway.clearSession();
    resetAllCalculators();
    if($("appShell")) $("appShell").hidden = true;
    if($("authGate")) $("authGate").hidden = false;
    closeModal("adminUsersModal");
    closeModal("changePwModal");
    showAuthMsg(reason || "", Boolean(reason));
  }

  async function initAuthGate(){
    try{
      const status = await AuthGateway.getStatus();
      maxBuildings = status.maxBuildings || 3;
      const setupBox = $("adminSetupCard");
      const loginBox = $("userLoginCard");
      if(status.needsAdminSetup){
        if(setupBox) setupBox.hidden = false;
        if(loginBox) loginBox.hidden = true;
        if($("setupAdminUsername")) $("setupAdminUsername").value = status.defaultAdminUsername || "admin";
      } else {
        if(setupBox) setupBox.hidden = true;
        if(loginBox) loginBox.hidden = false;
      }
    }catch(err){
      showAuthMsg(err.message || "Unable to connect to authentication server.", true);
    }
  }

  function bindUi(){
    $("setupAdminForm")?.addEventListener("submit", async e => {
      e.preventDefault();
      showAuthMsg("");
      const username = ($("setupAdminUsername")?.value || "admin").trim();
      const password = $("setupAdminPassword")?.value || "";
      const confirm = $("setupAdminConfirm")?.value || "";
      if(password !== confirm){
        showAuthMsg("Passwords do not match.", true);
        return;
      }
      try{
        const res = await AuthGateway.setupAdmin(username, password);
        $("setupAdminForm").reset();
        enterWorkspace(res);
      }catch(err){
        showAuthMsg(err.message || "Setup failed.", true);
      }
    });

    $("loginForm")?.addEventListener("submit", async e => {
      e.preventDefault();
      showAuthMsg("");
      const username = ($("loginUsername")?.value || "").trim();
      const password = $("loginPassword")?.value || "";
      try{
        const res = await AuthGateway.loginWithCredentials(username, password);
        $("loginPassword").value = "";
        enterWorkspace(res);
      }catch(err){
        showAuthMsg(err.message || "Invalid username or password.", true);
      }
    });

    $("toggleLoginPwBtn")?.addEventListener("click", () => {
      const pw = $("loginPassword");
      if(!pw) return;
      const show = pw.type === "password";
      pw.type = show ? "text" : "password";
      $("toggleLoginPwBtn").textContent = show ? "Hide" : "Show";
    });

    $("navLogoutBtn")?.addEventListener("click", () => {
      handleSessionExpired("");
      initAuthGate();
    });

    $("vaultSaveBtn")?.addEventListener("click", () => saveBuilding(false));
    $("vaultSaveNewBtn")?.addEventListener("click", () => saveBuilding(true));
    $("vaultNewBlankBtn")?.addEventListener("click", () => {
      activeBuildingId = null;
      resetAllCalculators();
      renderBuildingVault();
      showVaultToast("Prepared blank building workspace.");
    });
    $("vaultDeleteBtn")?.addEventListener("click", () => {
      if(activeBuildingId) deleteBuildingById(activeBuildingId);
    });

    // Admin Users Modal
    $("navAdminBtn")?.addEventListener("click", () => {
      setAdminMsg("");
      if($("adminCredBanner")) $("adminCredBanner").hidden = true;
      if($("adminResetRow")) $("adminResetRow").hidden = true;
      openModal("adminUsersModal");
      loadAdminUsers();
    });
    $("closeAdminModalBtn")?.addEventListener("click", () => closeModal("adminUsersModal"));

    $("adminCreateUserForm")?.addEventListener("submit", async e => {
      e.preventDefault();
      setAdminMsg("");
      const username = ($("admNewUsername")?.value || "").trim();
      const displayName = ($("admNewDisplayName")?.value || "").trim();
      const password = $("admNewPassword")?.value || "";
      try{
        await AuthGateway.fetchJson("/api/admin/users", {
          method: "POST",
          body: JSON.stringify({ username, displayName, password })
        });
        if($("adminCredBanner") && $("adminCredText")){
          $("adminCredText").textContent = `Username: ${username}  |  Password: ${password}`;
          $("adminCredBanner").hidden = false;
        }
        $("adminCreateUserForm").reset();
        setAdminMsg(`Created account "${username}". Share these login credentials with the user.`, false);
        await loadAdminUsers();
      }catch(err){
        setAdminMsg(err.message || "Could not create user.", true);
      }
    });

    $("copyAdminCredBtn")?.addEventListener("click", () => {
      const txt = $("adminCredText")?.textContent || "";
      if(!txt) return;
      try{
        navigator.clipboard.writeText(txt).then(
          () => setAdminMsg("Copied login credentials to clipboard.", false),
          () => setAdminMsg("Copy blocked — copy the credentials text manually.", true)
        );
      }catch{
        setAdminMsg("Copy blocked — copy the credentials text manually.", true);
      }
    });

    $("adminResetSaveBtn")?.addEventListener("click", async () => {
      const uid = $("adminResetUserId")?.value || "";
      const uname = $("adminResetUsernameLabel")?.textContent || "";
      const newPw = $("adminResetPassword")?.value || "";
      if(!uid || newPw.length < 6){
        setAdminMsg("New password must be at least 6 characters.", true);
        return;
      }
      try{
        await AuthGateway.fetchJson(`/api/admin/users/${encodeURIComponent(uid)}`, {
          method: "PATCH",
          body: JSON.stringify({ password: newPw })
        });
        if($("adminCredBanner") && $("adminCredText")){
          $("adminCredText").textContent = `Username: ${uname}  |  New Password: ${newPw}`;
          $("adminCredBanner").hidden = false;
        }
        if($("adminResetRow")) $("adminResetRow").hidden = true;
        setAdminMsg(`Password reset for "${uname}".`, false);
        await loadAdminUsers();
      }catch(err){
        setAdminMsg(err.message || "Could not reset password.", true);
      }
    });

    $("adminResetCancelBtn")?.addEventListener("click", () => {
      if($("adminResetRow")) $("adminResetRow").hidden = true;
    });

    // Change Password Modal
    $("navChangePwBtn")?.addEventListener("click", () => {
      if($("changePwMsg")) $("changePwMsg").hidden = true;
      $("changePwForm")?.reset();
      openModal("changePwModal");
    });
    $("closeChangePwBtn")?.addEventListener("click", () => closeModal("changePwModal"));
    $("changePwForm")?.addEventListener("submit", async e => {
      e.preventDefault();
      const curPw = $("curPasswordInput")?.value || "";
      const newPw = $("newPasswordInput")?.value || "";
      const confPw = $("confPasswordInput")?.value || "";
      const msgEl = $("changePwMsg");
      if(newPw !== confPw){
        if(msgEl){ msgEl.textContent = "New passwords do not match."; msgEl.className = "auth-msg fail"; msgEl.hidden = false; }
        return;
      }
      try{
        const res = await AuthGateway.changePassword(curPw, newPw);
        if(res.token) memToken = res.token;
        if(msgEl){ msgEl.textContent = "Password updated successfully."; msgEl.className = "auth-msg ok"; msgEl.hidden = false; }
        $("changePwForm").reset();
      }catch(err){
        if(msgEl){ msgEl.textContent = err.message; msgEl.className = "auth-msg fail"; msgEl.hidden = false; }
      }
    });
  }

  bindUi();
  initAuthGate();
})();

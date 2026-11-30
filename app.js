const $ = (s) => document.getElementById(s);
const inr = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
const escapeHtml = (str) =>
  String(str ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));

// Set to your Google Apps Script web-app URL to also store records in Google Sheets.
const SHEETS_URL = "";

const tabs = [
  ["loan", "Loan eligibility"],
  ["cs", "Credit score"],
  ["emi", "EMI calculator"],
  ["ai", "AI tips"],
  ["rec", "Saved records"]
];

const navEl = $("nav");
tabs.forEach(([id, label], idx) => {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.id = "tab-" + id;
  btn.textContent = label;
  btn.setAttribute("aria-selected", idx === 0 ? "true" : "false");
  if (idx === 0) btn.className = "on";

  btn.addEventListener("click", () => {
    document.querySelectorAll("nav button").forEach((b) => {
      b.classList.remove("on");
      b.setAttribute("aria-selected", "false");
    });
    btn.classList.add("on");
    btn.setAttribute("aria-selected", "true");

    document.querySelectorAll(".pane").forEach((p) => p.classList.remove("on"));
    $("p-" + id).classList.add("on");

    if (id === "rec") drawRec();
  });

  navEl.appendChild(btn);
});

const ctx = {};

function emi(principal, annualRate, years) {
  const r = annualRate / 1200;
  const n = years * 12;
  if (n <= 0) return 0;
  if (!r) return principal / n;
  const factor = Math.pow(1 + r, n);
  return (principal * r * factor) / (factor - 1);
}

function maxLoan(maxEmi, annualRate, years) {
  const r = annualRate / 1200;
  const n = years * 12;
  if (n <= 0 || maxEmi <= 0) return 0;
  if (!r) return maxEmi * n;
  const factor = Math.pow(1 + r, n);
  return (maxEmi * (factor - 1)) / (r * factor);
}

function check(rules) {
  let ok = true;
  rules.forEach(([id, min, max, name]) => {
    const el = $(id);
    const raw = el.value.trim();
    const errEl = el.parentElement.querySelector(".em");
    const num = Number(raw);
    let msg = "";

    if (raw === "" || Number.isNaN(num) || !Number.isFinite(num)) {
      msg = "Enter " + name;
    } else if (num < min || num > max) {
      msg = `${name} must be between ${min} and ${max}`;
    }

    el.classList.toggle("err", Boolean(msg));
    if (errEl) errEl.textContent = msg;
    if (msg) ok = false;
  });
  return ok;
}

function save(type, data) {
  let records = [];
  try {
    records = JSON.parse(localStorage.getItem("fs_rec") || "[]");
    if (!Array.isArray(records)) records = [];
  } catch (e) {
    records = [];
  }

  const entry = {
    type,
    time: new Date().toLocaleString(),
    ...data
  };

  records.unshift(entry);
  try {
    localStorage.setItem("fs_rec", JSON.stringify(records.slice(0, 30)));
  } catch (e) {
    // Ignore storage quota / privacy mode errors
  }

  if (SHEETS_URL) {
    fetch(SHEETS_URL, {
      method: "POST",
      mode: "no-cors",
      body: JSON.stringify({ type, ...data })
    }).catch(() => {});
  }
}

function drawRec() {
  let records = [];
  try {
    records = JSON.parse(localStorage.getItem("fs_rec") || "[]");
    if (!Array.isArray(records)) records = [];
  } catch (e) {
    records = [];
  }

  if (!records.length) {
    $("recOut").innerHTML = '<p class="muted">Nothing saved yet. Results are saved when you run a check.</p>';
    return;
  }

  const rows = records
    .map(
      (r) =>
        `<tr><td>${escapeHtml(r.time)}</td><td>${escapeHtml(r.type)}</td><td>${escapeHtml(r.summary)}</td></tr>`
    )
    .join("");

  $("recOut").innerHTML = `<table><thead><tr><th>When</th><th>Module</th><th>Summary</th></tr></thead><tbody>${rows}</tbody></table>`;
}

$("clr").addEventListener("click", () => {
  try {
    localStorage.removeItem("fs_rec");
  } catch (e) {}
  drawRec();
});

$("chk").addEventListener("click", () => {
  const valid = check([
    ["age", 18, 75, "age"],
    ["inc", 0, 10000000, "monthly income"],
    ["cs", 300, 900, "credit score"],
    ["ex", 0, 10000000, "existing EMIs"],
    ["amt", 10000, 100000000, "loan amount"],
    ["ten", 1, 30, "tenure"],
    ["rate", 1, 36, "interest rate"]
  ]);
  if (!valid) return;

  const num = (id) => Number($(id).value);
  const age = num("age");
  const inc = num("inc");
  const cs = num("cs");
  const ex = num("ex");
  const amt = num("amt");
  const ten = num("ten");
  const rate = num("rate");
  const emp = $("emp").value;

  const foir = cs >= 750 ? 0.55 : cs >= 700 ? 0.5 : cs >= 650 ? 0.4 : 0.3;
  const room = Math.max(0, inc * foir - ex);
  const max = maxLoan(room, rate, ten);
  const monthlyEmi = emi(amt, rate, ten);
  const ratio = inc > 0 ? (monthlyEmi + ex) / inc : 1;

  const reasons = [];
  let score = 0;

  if (cs >= 750) {
    score += 40;
    reasons.push("Strong credit score.");
  } else if (cs >= 700) {
    score += 30;
    reasons.push("Good credit score.");
  } else if (cs >= 650) {
    score += 18;
    reasons.push("Average credit score; lenders may charge a higher rate.");
  } else {
    reasons.push("Credit score is below 650, which most lenders reject.");
  }

  const ratioPct = Math.round(ratio * 100);
  if (ratio <= 0.4) {
    score += 30;
    reasons.push(`Total EMIs would use ${ratioPct}% of income, which is comfortable.`);
  } else if (ratio <= 0.55) {
    score += 15;
    reasons.push(`Total EMIs would use ${ratioPct}% of income, which is tight.`);
  } else {
    reasons.push(`Total EMIs would use ${ratioPct}% of income, above the usual 50–55% limit.`);
  }

  if (emp === "salaried") {
    score += 20;
  } else if (emp === "unemployed") {
    score -= 30;
    reasons.push("No regular income source.");
  } else {
    score += 12;
    reasons.push("Self-employed/business applicants usually need 2–3 years of ITR.");
  }

  const ageLimit = emp === "salaried" ? 60 : 65;
  if (age < 21 || age + ten > ageLimit + 5) {
    reasons.push("Age plus tenure goes beyond typical lender limits.");
  } else {
    score += 10;
  }

  if (inc < 15000) {
    score -= 15;
    reasons.push("Income is below the common ₹15,000 minimum.");
  }

  const verdict =
    score >= 75 && amt <= max
      ? ["Likely eligible", "ok", "Low"]
      : score >= 45
      ? ["Conditionally eligible", "mid", "Medium"]
      : ["Unlikely to be approved", "bad", "High"];

  if (amt > max) {
    reasons.push(
      `You asked for more than your estimated limit of ${inr(max)}. Try a longer tenure or smaller amount.`
    );
  }

  Object.assign(ctx, {
    age,
    inc,
    cs,
    ex,
    amt,
    ten,
    rate,
    emp,
    verdict: verdict[0],
    risk: verdict[2],
    ratio: ratioPct,
    max: Math.round(max)
  });

  const barColor = ratio > 0.55 ? "var(--bad)" : ratio > 0.4 ? "var(--mid)" : "var(--acc)";
  $("loanOut").innerHTML = `
    <span class="tag ${verdict[1]}">${verdict[0]}</span>
    <div class="big">${inr(max)}</div>
    <div class="muted">Estimated maximum loan</div>
    <div class="stat"><span>EMI for ${inr(amt)}</span><b>${inr(monthlyEmi)}</b></div>
    <div class="stat"><span>Risk level</span><b>${verdict[2]}</b></div>
    <div class="stat"><span>EMI-to-income</span><b>${ratioPct}%</b></div>
    <div class="bar"><i style="width:${Math.min(100, Math.max(0, ratioPct))}%;background:${barColor}"></i></div>
    <ul class="r">${reasons.map((w) => `<li>${escapeHtml(w)}</li>`).join("")}</ul>
  `;

  save("Loan", { summary: `${verdict[0]}, ask ${inr(amt)}, limit ${inr(max)}` });
});

$("csb").addEventListener("click", () => {
  const valid = check([
    ["c1", 0, 100, "on-time %"],
    ["c2", 0, 100, "utilisation %"],
    ["c3", 0, 50, "history years"],
    ["c4", 0, 30, "enquiries"]
  ]);
  if (!valid) return;

  const p = Number($("c1").value) / 100;
  const u = Number($("c2").value);
  const a = Math.min(Number($("c3").value) / 10, 1);
  const q = Number($("c4").value);
  const m = Number($("c5").value);

  const uf = u <= 30 ? 1 : Math.max(0, 1 - (u - 30) / 70);
  const qf = Math.max(0, 1 - q / 8);
  const mf = ((m - 1) / 2) * 0.5 + 0.5;
  const pw = Math.pow(p, 3);

  const parts = [
    ["Payment history", pw, 35],
    ["Credit utilisation", uf, 30],
    ["History length", a, 15],
    ["Recent enquiries", qf, 10],
    ["Credit mix", mf, 10]
  ];

  const rawScore = 300 + 600 * parts.reduce((sum, item) => sum + item[1] * item[2] / 100, 0);
  const score = Math.round(rawScore);
  const band =
    score >= 750
      ? ["Excellent", "ok"]
      : score >= 700
      ? ["Good", "ok"]
      : score >= 650
      ? ["Fair", "mid"]
      : ["Needs work", "bad"];

  const tips = [];
  if (p < 0.98) tips.push("Pay every EMI and card bill on time; this is the biggest factor.");
  if (u > 30) tips.push("Bring card utilisation under 30% of your limit.");
  if (q > 2) tips.push("Avoid new applications for 6 months.");
  if (a < 0.5) tips.push("Keep old accounts open to lengthen your history.");
  if (!tips.length) tips.push("Your habits look healthy. Keep them steady.");

  ctx.score = score;
  ctx.band = band[0];

  const circumference = 2 * Math.PI * 54;
  const offset = circumference * (1 - (score - 300) / 600);

  $("csOut").innerHTML = `
    <div style="text-align:center">
      <svg width="150" height="150" viewBox="0 0 130 130" aria-label="Estimated credit score ${score}">
        <circle cx="65" cy="65" r="54" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="12"/>
        <circle cx="65" cy="65" r="54" fill="none" stroke="var(--acc)" stroke-width="12" stroke-linecap="round"
          stroke-dasharray="${circumference}" stroke-dashoffset="${offset}" transform="rotate(-90 65 65)"/>
        <text x="65" y="72" text-anchor="middle" fill="currentColor" font-size="28" font-weight="700" font-family="Sora,sans-serif">${score}</text>
      </svg><br>
      <span class="tag ${band[1]}">${band[0]}</span>
    </div>
    ${parts
      .map(
        (item) => `
      <div style="margin-top:10px;font-size:13px">
        ${escapeHtml(item[0])}
        <div class="bar"><i style="width:${Math.round(item[1] * 100)}%"></i></div>
      </div>`
      )
      .join("")}
    <ul class="r">${tips.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>
  `;

  save("Credit score", { summary: `Estimated ${score} (${band[0]})` });
});

function drawEmi() {
  const P = +$("eA").value;
  const r = +$("eR").value;
  const n = +$("eT").value;
  const monthlyEmi = emi(P, r, n);
  const totalPayable = monthlyEmi * n * 12;
  const totalInterest = Math.max(0, totalPayable - P);
  const principalPct = totalPayable > 0 ? (P / totalPayable) * 100 : 100;

  $("lA").textContent = inr(P);
  $("lR").textContent = r + "%";
  $("lT").textContent = n + (n === 1 ? " yr" : " yrs");

  $("emiOut").innerHTML = `
    <div class="muted">Monthly EMI</div>
    <div class="big" style="margin-top:0">${inr(monthlyEmi)}</div>
    <div style="display:flex;gap:18px;align-items:center;margin:14px 0">
      <svg width="110" height="110" viewBox="0 0 42 42" aria-label="Principal vs interest breakdown">
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--acc2)" stroke-width="6"/>
        <circle cx="21" cy="21" r="15.9" fill="none" stroke="var(--acc)" stroke-width="6"
          stroke-dasharray="${principalPct} ${100 - principalPct}" transform="rotate(-90 21 21)"/>
      </svg>
      <div style="font-size:13px">
        <div style="color:var(--acc)">■ Principal ${inr(P)}</div>
        <div style="color:var(--acc2)">■ Interest ${inr(totalInterest)}</div>
      </div>
    </div>
    <div class="stat"><span>Total payable</span><b>${inr(totalPayable)}</b></div>
    <div class="stat"><span>Interest share</span><b>${Math.round(100 - principalPct)}%</b></div>
  `;
}

["eA", "eR", "eT"].forEach((id) => $(id).addEventListener("input", drawEmi));
drawEmi();

function fallbackTips() {
  const tips = [];
  if (ctx.cs && ctx.cs < 700) {
    tips.push("Raise your score above 700 before applying; pay dues on time and cut card use.");
  }
  if (ctx.ratio > 40) {
    tips.push(`EMIs would take ${ctx.ratio}% of income. A longer tenure or smaller loan brings it under 40%.`);
  }
  if (ctx.score && ctx.score < 700) {
    tips.push(`Your estimated credit score is ${ctx.score}. Focus on utilisation under 30%.`);
  }
  tips.push(
    "Build an emergency fund of 6 months of expenses before taking new debt.",
    "Compare rates from at least three lenders; even 0.5% saves lakhs on long loans.",
    "Prepay part of the principal each year to cut total interest."
  );
  return tips.map((x) => "• " + x).join("\n");
}

$("aiB").addEventListener("click", async () => {
  const out = $("aiOut");
  out.textContent = "Thinking…";
  const prompt = `You are a careful Indian personal-finance assistant. User data: ${JSON.stringify(
    ctx
  )}. Question: ${
    $("q").value || "Give me tips to improve my loan chances and manage EMIs."
  } Reply with 4-6 short, practical bullet tips in plain language. No guarantees; end with one line that this is general guidance, not financial advice.`;

  try {
    const sampler = window.claude && (await window.claude.use("sample"));
    if (!sampler) throw new Error("No AI sampler available");
    const res = await sampler(prompt, {
      cache: false,
      onText: (chunk) => {
        out.textContent = chunk.text;
      }
    });
    out.textContent = res.text;
  } catch (e) {
    out.textContent =
      fallbackTips() +
      "\n\n(Built-in tips shown. Connect your AI backend/API on your deployed site for personalised advice.)";
  }

  save("AI tips", { summary: "Requested tips" });
});

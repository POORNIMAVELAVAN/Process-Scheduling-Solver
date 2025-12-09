// Parse space-separated numbers
function parseList(str) {
    if (!str.trim()) return [];
    return str.trim().split(/\s+/).map(Number);
}
// Show / hide quantum & priority fields
const algoSelect = document.getElementById("algorithm");
const quantumField = document.getElementById("quantum-field");
const priorityField = document.getElementById("priority-field");

function updateExtraFields() {
    const a = algoSelect.value;
    quantumField.style.display = (a === "rr") ? "block" : "none";
    priorityField.style.display = (a === "priority-non" || a === "priority-pre") ? "block" : "none";
}
algoSelect.addEventListener("change", updateExtraFields);
updateExtraFields();
// Main solve handler
document.getElementById("solveBtn").addEventListener("click", () => {
    const errorEl = document.getElementById("error");
    errorEl.textContent = "";

    const arrival = parseList(document.getElementById("arrival").value);
    const burst = parseList(document.getElementById("burst").value);

    if (arrival.length === 0 || burst.length === 0) {
        errorEl.textContent = "Please enter arrival and burst times.";
        return;
    }
    if (arrival.length !== burst.length) {
        errorEl.textContent = "Arrival and burst lists must have the same number of values.";
        return;
    }

    const n = arrival.length;
    let processes = [];
    for (let i = 0; i < n; i++) {
        if (isNaN(arrival[i]) || isNaN(burst[i]) || burst[i] <= 0) {
            errorEl.textContent = "All arrival and burst values must be valid numbers (burst > 0).";
            return;
        }
        processes.push({
            id: String.fromCharCode(65 + i), // A, B, C...
            arrival: arrival[i],
            burst: burst[i]
        });
    }

    const algo = algoSelect.value;
    let priorities = [];
    let quantum = null;

    if (algo === "rr") {
        quantum = Number(document.getElementById("quantum").value);
        if (!quantum || quantum <= 0) {
            errorEl.textContent = "Please enter a valid time quantum for Round Robin.";
            return;
        }
    }

    if (algo === "priority-non" || algo === "priority-pre") {
        priorities = parseList(document.getElementById("priorities").value);
        if (priorities.length !== n) {
            errorEl.textContent = "Priorities list must have the same count as arrivals and bursts.";
            return;
        }
        for (let i = 0; i < n; i++) {
            if (isNaN(priorities[i])) {
                errorEl.textContent = "All priorities must be numbers.";
                return;
            }
            processes[i].priority = priorities[i];
        }
    }

    let result;
    switch (algo) {
        case "fcfs":
            result = solveFCFS(processes);
            break;
        case "sjf":
            result = solveSJF(processes);
            break;
        case "srtf":
            result = solveSRTF(processes);
            break;
        case "rr":
            result = solveRR(processes, quantum);
            break;
        case "priority-non":
            result = solvePriorityNon(processes);
            break;
        case "priority-pre":
            result = solvePriorityPre(processes);
            break;
        default:
            errorEl.textContent = "Unknown algorithm.";
            return;
    }

    render(result, algo);
});
// ---------- Algorithm implementations ----------
// Non-preemptive FCFS
function solveFCFS(proc) {
    const p = proc.map(o => ({...o}));
    p.sort((a, b) => a.arrival - b.arrival);

    let time = 0;
    const gantt = [];

    for (const pr of p) {
        if (time < pr.arrival) time = pr.arrival;
        const start = time;
        const end = start + pr.burst;
        pr.finish = end;
        pr.tat = pr.finish - pr.arrival;
        pr.wait = pr.tat - pr.burst;
        gantt.push({ id: pr.id, start, end });
        time = end;
    }
    return { processes: p, gantt };
}
// Non-preemptive SJF
function solveSJF(proc) {
    const p = proc.map(o => ({...o}));
    const n = p.length;
    const done = new Array(n).fill(false);
    let time = 0, completed = 0;
    const gantt = [];

    while (completed < n) {
        let idx = -1;
        let bestBurst = Infinity;

        for (let i = 0; i < n; i++) {
            if (!done[i] && p[i].arrival <= time && p[i].burst < bestBurst) {
                bestBurst = p[i].burst;
                idx = i;
            }
        }

        if (idx === -1) {
            time++;
            continue;
        }

        const pr = p[idx];
        const start = time;
        const end = start + pr.burst;
        pr.finish = end;
        pr.tat = pr.finish - pr.arrival;
        pr.wait = pr.tat - pr.burst;
        done[idx] = true;
        completed++;
        gantt.push({ id: pr.id, start, end });
        time = end;
    }
    return { processes: p, gantt };
}
// Preemptive SRTF
function solveSRTF(proc) {
    const p = proc.map(o => ({...o, remaining: o.burst}));
    const n = p.length;
    let time = Math.min(...p.map(pr => pr.arrival));
    let completed = 0;
    const gantt = [];
    let current = null;

    while (completed < n) {
        let idx = -1;
        let bestRem = Infinity;
        for (let i = 0; i < n; i++) {
            if (p[i].arrival <= time && p[i].remaining > 0 && p[i].remaining < bestRem) {
                bestRem = p[i].remaining;
                idx = i;
            }
        }

        if (idx === -1) {
            time++;
            continue;
        }

        if (!current || current.i !== idx) {
            if (current) current.end = time;
            current = { id: p[idx].id, start: time, end: null, i: idx };
            gantt.push(current);
        }

        p[idx].remaining--;
        time++;

        if (p[idx].remaining === 0) {
            p[idx].finish = time;
            p[idx].tat = p[idx].finish - p[idx].arrival;
            p[idx].wait = p[idx].tat - p[idx].burst;
            completed++;
        }
    }
    if (current && current.end === null) current.end = time;

    const compact = gantt.map(g => ({id: g.id, start: g.start, end: g.end}));
    return { processes: p, gantt: compact };
}

// ---------- FIXED ROUND ROBIN ----------
function solveRR(proc, quantum) {
    const p = proc.map(o => ({...o, remaining: o.burst}));
    const n = p.length;
    const gantt = [];
    const ready = [];
    let time = Math.min(...p.map(pr => pr.arrival));

    const enqueued = new Array(n).fill(false);
    // enqueue all already-arrived processes at start
    for (let i = 0; i < n; i++) {
        if (p[i].arrival <= time) {
            ready.push(i);
            enqueued[i] = true;
        }
    }

    while (ready.length > 0 || p.some(pr => pr.remaining > 0)) {
        if (ready.length === 0) {
            // no ready process → jump to next arrival
            let next = Infinity;
            for (let i = 0; i < n; i++)
                if (!enqueued[i] && p[i].arrival < next)
                    next = p[i].arrival;

            time = next;

            for (let i = 0; i < n; i++) {
                if (!enqueued[i] && p[i].arrival <= time) {
                    ready.push(i);
                    enqueued[i] = true;
                }
            }
            continue;
        }

        const idx = ready.shift();
        const pr = p[idx];

        const start = time;
        const run = Math.min(quantum, pr.remaining);
        const end = start + run;
        // merge gantt blocks
        const last = gantt[gantt.length - 1];
        if (last && last.id === pr.id && last.end === start) {
            last.end = end;
        } else {
            gantt.push({ id: pr.id, start, end });
        }

        pr.remaining -= run;
        time = end;
        // enqueue new arrivals
        for (let i = 0; i < n; i++) {
            if (!enqueued[i] && p[i].arrival <= time) {
                ready.push(i);
                enqueued[i] = true;
            }
        }

        if (pr.remaining > 0) {
            ready.push(idx);
        } else {
            pr.finish = time;
            pr.tat = pr.finish - pr.arrival;
            pr.wait = pr.tat - pr.burst;
        }
    }

    return { processes: p, gantt };
}
// Priority non-preemptive
function solvePriorityNon(proc) {
    const p = proc.map(o => ({...o}));
    const n = p.length;
    const done = new Array(n).fill(false);
    const gantt = [];
    let time = 0, completed = 0;

    while (completed < n) {
        let idx = -1;
        let bestPri = Infinity;

        for (let i = 0; i < n; i++) {
            if (!done[i] && p[i].arrival <= time && p[i].priority < bestPri) {
                bestPri = p[i].priority;
                idx = i;
            }
        }

        if (idx === -1) {
            time++;
            continue;
        }

        const pr = p[idx];
        const start = time;
        const end = start + pr.burst;
        pr.finish = end;
        pr.tat = pr.finish - pr.arrival;
        pr.wait = pr.tat - pr.burst;
        done[idx] = true;
        completed++;
        gantt.push({ id: pr.id, start, end });
        time = end;
    }
    return { processes: p, gantt };
}
// Priority preemptive
function solvePriorityPre(proc) {
    const p = proc.map(o => ({...o, remaining: o.burst}));
    const n = p.length;
    const gantt = [];
    let time = Math.min(...p.map(pr => pr.arrival));
    let completed = 0;
    let current = null;

    while (completed < n) {
        let idx = -1;
        let bestPri = Infinity;

        for (let i = 0; i < n; i++) {
            if (p[i].arrival <= time && p[i].remaining > 0 && p[i].priority < bestPri) {
                bestPri = p[i].priority;
                idx = i;
            }
        }

        if (idx === -1) {
            time++;
            continue;
        }

        if (!current || current.i !== idx) {
            if (current) current.end = time;
            current = { id: p[idx].id, start: time, end: null, i: idx };
            gantt.push(current);
        }

        p[idx].remaining--;
        time++;

        if (p[idx].remaining === 0) {
            p[idx].finish = time;
            p[idx].tat = p[idx].finish - p[idx].arrival;
            p[idx].wait = p[idx].tat - p[idx].burst;
            completed++;
        }
    }
    if (current && current.end === null) current.end = time;

    const compact = gantt.map(g => ({id: g.id, start: g.start, end: g.end}));
    return { processes: p, gantt: compact };
}
// ---------- Render ----------
function render(result, algo) {
    const outCard = document.getElementById("output-card");
    outCard.style.display = "block";

    const badge = document.getElementById("algoBadge");
    const map = {
        "fcfs": "FCFS",
        "sjf": "SJF (non-preemptive)",
        "srtf": "SRTF",
        "rr": "Round Robin",
        "priority-non": "Priority (non-preemptive)",
        "priority-pre": "Priority (preemptive)"
    };
    badge.textContent = map[algo] || "";

    const ganttDiv = document.getElementById("gantt");
    ganttDiv.innerHTML = "";
    result.gantt.forEach(block => {
        const el = document.createElement("div");
        el.className = "gantt-block";
        el.innerHTML = `<span>${block.id}</span><span class="gantt-time">${block.end}</span>`;
        ganttDiv.appendChild(el);
    });

    const tbody = document.querySelector("#resultTable tbody");
    tbody.innerHTML = "";
    let sumWT = 0, sumTAT = 0;

    const sortedById = [...result.processes].sort((a, b) => a.id.localeCompare(b.id));

    sortedById.forEach(p => {
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td>${p.id}</td>
            <td>${p.arrival}</td>
            <td>${p.burst}</td>
            <td>${p.finish}</td>
            <td>${p.tat}</td>
            <td>${p.wait}</td>
        `;
        tbody.appendChild(tr);
        sumWT += p.wait;
        sumTAT += p.tat;
    });

    const n = sortedById.length;
    document.getElementById("avgTAT").textContent =
        `${sumTAT} / ${n} = ${(sumTAT / n).toFixed(2)}`;
    document.getElementById("avgWT").textContent =
        `${sumWT} / ${n} = ${(sumWT / n).toFixed(2)}`;

    outCard.scrollIntoView({ behavior: "smooth" });
}

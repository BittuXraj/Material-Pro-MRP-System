
const MRP_API = "https://sunny-stillness-production.up.railway.app/api/mrp/calculate";

let mrpResults = [];
let includedProductionOrders = [];
let missingBomOrders = [];
let lastCalculatedData = null;

const $ = (id) => document.getElementById(id);

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function showMrpToast(message) {
    const toast = $("mrpToast");
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 3000);
}

async function calculateMRP() {
    const button = $("calculateMrpBtn");
    button.disabled = true;
    button.textContent = "Calculating...";

    try {
        const response = await fetch(MRP_API);

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "MRP calculation failed.");
        }

        lastCalculatedData = data;
        mrpResults = data.materials || [];
        includedProductionOrders = data.included_orders || [];
        missingBomOrders = data.missing_bom_orders || [];

        updateMrpStats(data);
        renderMrpReport();
        renderIncludedOrders();

        $("lastCalculated").textContent =
            "Last calculated: " + new Date().toLocaleString();

        showMrpToast("MRP calculation completed successfully.");

    } catch (error) {
        console.error("MRP error:", error);
        showMrpToast(error.message || "Unable to calculate MRP.");

    } finally {
        button.disabled = false;
        button.textContent = "Calculate MRP";
    }
}

function updateMrpStats(data) {
    $("totalMrpOrders").textContent =
        data.production_orders ?? 0;

    $("totalMaterials").textContent =
        data.materials_required ?? 0;

    $("shortageMaterials").textContent =
        data.materials_with_shortage ?? 0;

    $("totalShortage").textContent =
        Number(data.total_net_shortage || 0).toLocaleString("en-IN");
}

function renderMrpReport() {
    const tableBody = $("mrpTableBody");

    const search = $("searchMaterial").value
        .toLowerCase()
        .trim();

    const filter = $("mrpFilter").value;

    const filteredResults = mrpResults.filter(item => {
        const matchesSearch =
            String(item.material_name).toLowerCase().includes(search) ||
            String(item.material_id).toLowerCase().includes(search);

        const matchesFilter =
            filter === "all" ||
            (filter === "shortage" && item.status === "Shortage") ||
            (filter === "available" && item.status === "Available");

        return matchesSearch && matchesFilter;
    });

    tableBody.innerHTML = "";

    $("mrpEmpty").style.display =
        filteredResults.length ? "none" : "block";

    if (!filteredResults.length && mrpResults.length) {
        $("mrpEmpty").querySelector("h3").textContent =
            "No matching materials found";

        $("mrpEmpty").querySelector("p").textContent =
            "Try changing your search or filter.";
    } else {
        $("mrpEmpty").querySelector("h3").textContent =
            "No MRP report available";

        $("mrpEmpty").querySelector("p").textContent =
            "Click Calculate MRP to generate material requirements.";
    }

    filteredResults.forEach(item => {
        const row = document.createElement("tr");

        row.innerHTML = `
            <td class="mrp-material-id">
                ${escapeHTML(item.material_id)}
            </td>

            <td>${escapeHTML(item.material_name)}</td>

            <td>${Number(item.gross_requirement).toLocaleString("en-IN")}</td>

            <td>${Number(item.available_stock).toLocaleString("en-IN")}</td>

            <td>${Number(item.net_requirement).toLocaleString("en-IN")}</td>

            <td>${escapeHTML(item.unit)}</td>

            <td>
                <span class="mrp-status ${
                    item.status === "Shortage" ? "shortage" : "available"
                }">
                    ${escapeHTML(item.status)}
                </span>
            </td>
        `;

        tableBody.appendChild(row);
    });
}

function renderIncludedOrders() {
    const container = $("includedOrders");

    if (!includedProductionOrders.length) {
        container.textContent =
            "No Planned or In Progress production orders found.";
        return;
    }

    let html = includedProductionOrders.map(order => `
        <div class="order-chip">
            <strong>${escapeHTML(order.id)}</strong>
            · ${escapeHTML(order.product_name)}
            · Qty: ${Number(order.quantity)}
            · ${escapeHTML(order.bom_status)}
        </div>
    `).join("");

    if (missingBomOrders.length) {
        html += `
            <div class="mrp-missing-bom">
                <strong>Warning: ${missingBomOrders.length} order(s) have no BOM.</strong>
                <p>
                    ${missingBomOrders.map(order =>
                        `${escapeHTML(order.id)} - ${escapeHTML(order.product_name)}`
                    ).join("<br>")}
                </p>
                <small>
                    These orders are included in the order count but excluded
                    from material requirement calculations.
                </small>
            </div>
        `;
    }

    container.innerHTML = html;
}

function exportMrpCSV() {
    if (!lastCalculatedData) {
        showMrpToast("Calculate MRP before exporting.");
        return;
    }

    const headers = [
        "Material ID",
        "Material Name",
        "Gross Requirement",
        "Available Stock",
        "Net Requirement",
        "Unit",
        "Status"
    ];

    const rows = mrpResults.map(item => [
        item.material_id,
        item.material_name,
        item.gross_requirement,
        item.available_stock,
        item.net_requirement,
        item.unit,
        item.status
    ]);

    const csvContent = [headers, ...rows]
        .map(row => row.map(value =>
            `"${String(value ?? "").replace(/"/g, '""')}"`
        ).join(","))
        .join("\r\n");

    const blob = new Blob(["\uFEFF" + csvContent], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "Material-Pro-MRP-Report.csv";

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);

    showMrpToast("MRP report exported successfully.");
}

$("calculateMrpBtn").addEventListener("click", calculateMRP);
$("searchMaterial").addEventListener("input", renderMrpReport);
$("mrpFilter").addEventListener("change", renderMrpReport);
$("exportMrpBtn").addEventListener("click", exportMrpCSV);

// Generate the report automatically when the page opens.
calculateMRP();

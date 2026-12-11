
const DASHBOARD_API = "https://sunny-stillness-production.up.railway.app/api/dashboard/";

const dateElement = document.getElementById("currentDate");

if (dateElement) {
    dateElement.textContent = new Date().toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric"
    });
}

// Mobile sidebar
const menuToggle = document.getElementById("menuToggle");
const sidebar = document.querySelector(".sidebar");

if (menuToggle && sidebar) {
    menuToggle.addEventListener("click", () => {
        sidebar.classList.toggle("open");
    });
}

document.addEventListener("click", event => {
    if (
        sidebar &&
        menuToggle &&
        sidebar.classList.contains("open") &&
        !sidebar.contains(event.target) &&
        !menuToggle.contains(event.target)
    ) {
        sidebar.classList.remove("open");
    }
});

function formatCurrency(value) {
    return Number(value || 0).toLocaleString("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0
    });
}

function safeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

async function loadDashboard() {
    try {
        const response = await fetch(DASHBOARD_API);

        if (!response.ok) {
            throw new Error("Dashboard API failed");
        }

        const data = await response.json();

        document.getElementById("totalMaterials").textContent =
            data.total_materials;

        document.getElementById("inventoryValue").textContent =
            formatCurrency(data.inventory_value);

        document.getElementById("lowStockCount").textContent =
            data.low_stock_count;

        document.getElementById("productionOrders").textContent =
            data.active_production_orders;

        // Low stock materials
        const shortagePanel = document.querySelector(".shortage-panel");

        if (shortagePanel) {
            const shortageItems = data.low_stock_materials.map(item => `
                <div class="shortage-item">
                    <div>
                        <strong>${safeHTML(item.name)}</strong>
                        <small>${safeHTML(item.id)}</small>
                    </div>
                    <span class="shortage-value">
                        ${Number(item.shortage).toLocaleString("en-IN")}
                        ${safeHTML(item.unit)}
                    </span>
                </div>
            `).join("");

            shortagePanel.querySelector(".alert-count").textContent =
                `${data.low_stock_count} Alerts`;

            shortagePanel.querySelectorAll(".shortage-item").forEach(item =>
                item.remove()
            );

            shortagePanel.insertAdjacentHTML("beforeend", shortageItems);

            if (!data.low_stock_materials.length) {
                shortagePanel.insertAdjacentHTML(
                    "beforeend",
                    '<p>No low-stock materials found.</p>'
                );
            }
        }

        // Recent production orders
        const productionBody = document.querySelector(".table-panel tbody");

        if (productionBody) {
            productionBody.innerHTML =
                data.recent_production_orders.map(order => {
                    const statusClass = {
                        "Planned": "pending",
                        "In Progress": "progress",
                        "Completed": "completed"
                    }[order.status] || "pending";

                    return `
                        <tr>
                            <td>${safeHTML(order.id)}</td>
                            <td>${safeHTML(order.product_name)}</td>
                            <td>${Number(order.quantity).toLocaleString("en-IN")} Units</td>
                            <td>${safeHTML(order.start_date)}</td>
                            <td>
                                <span class="badge ${statusClass}">
                                    ${safeHTML(order.status)}
                                </span>
                            </td>
                        </tr>
                    `;
                }).join("");
        }

        console.log("Dashboard data loaded successfully");

    } catch (error) {
        console.error("Dashboard error:", error);
        console.error("Unable to load live dashboard data.");
    }
}

loadDashboard();

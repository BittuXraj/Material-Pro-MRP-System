
/* MATERIAL PRO - INVENTORY MANAGEMENT */

const MATERIAL_API = "https://sunny-stillness-production.up.railway.app/api/materials/";
const MOVEMENT_API = "https://sunny-stillness-production.up.railway.app/api/inventory/movements";

let materials = [];
let movements = [];

// API REQUEST
async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    let result = {};

    try {
        result = await response.json();
    } catch {
        result = {};
    }

    if (!response.ok) {
        throw new Error(result.error || `Request failed: ${response.status}`);
    }

    return result;
}

// LOAD DATA FROM MYSQL
async function loadData() {
    try {
        const [materialsData, movementsData] = await Promise.all([
            apiRequest(MATERIAL_API),
            apiRequest(MOVEMENT_API)
        ]);

        materials = materialsData;
        movements = movementsData;

        renderAll();

    } catch (error) {
        console.error("Inventory loading error:", error);
        showInventoryToast("Unable to load inventory. Check backend server.");
    }
}

// STOCK STATUS
function getStockStatus(item) {
    const quantity = Number(item.quantity);
    const minimum = Number(item.minimum);

    if (quantity === 0) return "Out of Stock";
    if (quantity <= minimum) return "Low Stock";

    return "In Stock";
}

// UPDATE STATISTICS
function updateStats() {
    const today = new Date().toDateString();

    const todayMovements = movements.filter(m =>
        new Date(m.created_at).toDateString() === today
    );

    const stockIn = todayMovements
        .filter(m => m.movement_type === "IN")
        .reduce((sum, m) => sum + Number(m.quantity), 0);

    const stockOut = todayMovements
        .filter(m => m.movement_type === "OUT")
        .reduce((sum, m) => sum + Number(m.quantity), 0);

    const low = materials.filter(
        m => getStockStatus(m) === "Low Stock"
    ).length;

    document.getElementById("totalItems").textContent =
        materials.length;

    document.getElementById("stockInToday").textContent =
        stockIn.toLocaleString("en-IN");

    document.getElementById("stockOutToday").textContent =
        stockOut.toLocaleString("en-IN");

    document.getElementById("lowStockItems").textContent = low;
}

// RENDER INVENTORY
function renderInventory() {
    const search = document
        .getElementById("inventorySearch")
        .value.toLowerCase().trim();

    const filter = document.getElementById("stockFilter").value;

    const filtered = materials.filter(item => {
        const status = getStockStatus(item);

        const matchesSearch =
            item.name.toLowerCase().includes(search) ||
            item.id.toLowerCase().includes(search);

        const matchesFilter = !filter || status === filter;

        return matchesSearch && matchesFilter;
    });

    const tbody = document.getElementById("inventoryTableBody");
    tbody.innerHTML = "";

    filtered.forEach(item => {
        const status = getStockStatus(item);

        let statusClass = "status-in";

        if (status === "Low Stock") statusClass = "status-low";
        if (status === "Out of Stock") statusClass = "status-out";

        const row = document.createElement("tr");

        const values = [
            item.id,
            item.name,
            item.category,
            `${item.quantity} ${item.unit}`,
            `${item.minimum} ${item.unit}`
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const statusCell = document.createElement("td");
        const badge = document.createElement("span");

        badge.className = `inventory-table-status ${statusClass}`;
        badge.textContent = status;

        statusCell.appendChild(badge);
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");
        const button = document.createElement("button");

        button.className = "stock-action";
        button.textContent = "Manage Stock";

        button.addEventListener("click", () => {
            openMovementModal(item.id);
        });

        actionCell.appendChild(button);
        row.appendChild(actionCell);

        tbody.appendChild(row);
    });

    document.getElementById("inventoryEmpty").hidden =
        filtered.length !== 0;

    document.getElementById("inventoryCount").textContent =
        `Showing ${filtered.length} of ${materials.length} materials`;

    updateStats();
}

// MOVEMENT HISTORY
function renderMovements() {
    const filter = document.getElementById("movementFilter").value;

    const filtered = movements.filter(m =>
        !filter || m.movement_type === filter
    );

    const tbody = document.getElementById("movementTableBody");
    tbody.innerHTML = "";

    filtered.forEach(m => {
        const row = document.createElement("tr");

        const date = new Date(m.created_at).toLocaleString("en-IN", {
            dateStyle: "medium",
            timeStyle: "short"
        });

        const material = materials.find(
            item => item.id === m.material_id
        );

        const values = [
            `TRX-${m.id}`,
            date,
            material
                ? `${material.name} (${m.material_id})`
                : m.material_id
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const typeCell = document.createElement("td");
        const typeBadge = document.createElement("span");

        typeBadge.className = m.movement_type === "IN"
            ? "movement-in"
            : "movement-out";

        typeBadge.textContent = m.movement_type === "IN"
            ? "Stock In"
            : "Stock Out";

        typeCell.appendChild(typeBadge);
        row.appendChild(typeCell);

        const quantityCell = document.createElement("td");

        quantityCell.className = m.movement_type === "IN"
            ? "quantity-in"
            : "quantity-out";

        quantityCell.textContent =
            `${m.movement_type === "IN" ? "+" : "-"}${m.quantity}`;

        row.appendChild(quantityCell);

        const referenceCell = document.createElement("td");

        // Reference and note are currently stored together in MySQL's note field.
        referenceCell.textContent = m.note || "—";

        row.appendChild(referenceCell);

        tbody.appendChild(row);
    });

    document.getElementById("movementEmpty").hidden =
        filtered.length !== 0;

    document.getElementById("movementCount").textContent =
        `Showing ${filtered.length} transactions`;
}

// POPULATE MATERIAL DROPDOWN
function populateMaterials() {
    const select = document.getElementById("movementMaterial");

    select.innerHTML = '<option value="">Choose a material</option>';

    materials.forEach(item => {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = `${item.name} (${item.id})`;
        select.appendChild(option);
    });
}

// MODAL
const modal = document.getElementById("movementModal");
const form = document.getElementById("movementForm");

function openMovementModal(materialId = "") {
    populateMaterials();

    form.reset();

    if (materialId) {
        document.getElementById("movementMaterial").value = materialId;
    }

    modal.classList.add("show");
}

function closeMovementModal() {
    modal.classList.remove("show");
    form.reset();
}

document.getElementById("openMovementBtn")
    .addEventListener("click", () => openMovementModal());

document.getElementById("closeMovementModal")
    .addEventListener("click", closeMovementModal);

document.getElementById("cancelMovement")
    .addEventListener("click", closeMovementModal);

modal.addEventListener("click", event => {
    if (event.target === modal) closeMovementModal();
});

// SAVE MOVEMENT TO MYSQL
form.addEventListener("submit", async event => {
    event.preventDefault();

    const materialId =
        document.getElementById("movementMaterial").value;

    const selectedType = document.querySelector(
        'input[name="movementType"]:checked'
    );

    if (!selectedType) {
        showInventoryToast("Please select Stock In or Stock Out.");
        return;
    }

    const type = selectedType.value;

    const quantity = Number(
        document.getElementById("movementQuantity").value
    );

    const reference =
        document.getElementById("movementReference").value.trim();

    const note =
        document.getElementById("movementNote").value.trim();

    const material = materials.find(m => m.id === materialId);

    if (!material) {
        showInventoryToast("Please select a valid material.");
        return;
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
        showInventoryToast("Enter a valid quantity.");
        return;
    }

    const currentQuantity = Number(material.quantity);

    if (type === "OUT" && quantity > currentQuantity) {
        showInventoryToast(
            `Insufficient stock! Available: ${currentQuantity}`
        );
        return;
    }

    const confirmed = confirm(
        `${type === "IN" ? "Add" : "Remove"} ${quantity} ${material.unit} ${material.name}?`
    );

    if (!confirmed) return;

    // Store reference and note together because the current database
    // table has only one note column.
    const combinedNote = [
        reference ? `Reference: ${reference}` : "",
        note ? `Note: ${note}` : ""
    ].filter(Boolean).join(" | ");

    const submitButton = form.querySelector('[type="submit"]');

    if (submitButton) submitButton.disabled = true;

    try {
        await apiRequest(MOVEMENT_API, {
            method: "POST",
            body: JSON.stringify({
                material_id: materialId,
                movement_type: type,
                quantity: quantity,
                note: combinedNote
            })
        });

        // Reload actual stock and history from MySQL.
        await loadData();

        closeMovementModal();

        showInventoryToast("Stock movement recorded successfully!");

    } catch (error) {
        console.error("Stock movement error:", error);
        showInventoryToast(error.message || "Could not record stock movement.");
    } finally {
        if (submitButton) submitButton.disabled = false;
    }
});

// SEARCH AND FILTER
document.getElementById("inventorySearch")
    .addEventListener("input", renderInventory);

document.getElementById("stockFilter")
    .addEventListener("change", renderInventory);

document.getElementById("movementFilter")
    .addEventListener("change", renderMovements);

// TOAST
let toastTimeout;

function showInventoryToast(message) {
    const toast = document.getElementById("inventoryToast");

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimeout);

    toastTimeout = setTimeout(() => {
        toast.classList.remove("show");
    }, 2800);
}

// REFRESH ALL MODULES
function renderAll() {
    renderInventory();
    renderMovements();
}

// INITIALIZE
loadData();

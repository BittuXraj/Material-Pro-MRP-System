
// MATERIAL PRO - MATERIAL MANAGEMENT
// Connected to Flask API + MySQL

const API_URL = "https://sunny-stillness-production.up.railway.app/api/materials/";

let materials = [];

// DOM ELEMENTS
const tableBody = document.getElementById("materialTableBody");
const materialForm = document.getElementById("materialForm");
const modal = document.getElementById("materialModal");
const searchInput = document.getElementById("searchMaterial");
const categoryFilter = document.getElementById("categoryFilter");

// API HELPER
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
        throw new Error(
            result.error || `Request failed: ${response.status}`
        );
    }

    return result;
}

// LOAD MATERIALS FROM MYSQL
async function loadMaterials() {
    try {
        materials = await apiRequest(API_URL);
        renderMaterials();
    } catch (error) {
        console.error("Loading materials failed:", error);
        showToast("Unable to load materials. Check backend server.");
    }
}

// GET STOCK STATUS
function getStatus(material) {
    if (Number(material.quantity) === 0) {
        return {
            label: "Out of Stock",
            className: "stock-out"
        };
    }

    if (Number(material.quantity) <= Number(material.minimum)) {
        return {
            label: "Low Stock",
            className: "stock-low"
        };
    }

    return {
        label: "In Stock",
        className: "stock-good"
    };
}

// UPDATE STATISTICS
function updateStatistics() {
    const total = materials.length;

    const out = materials.filter(
        item => Number(item.quantity) === 0
    ).length;

    const low = materials.filter(
        item => Number(item.quantity) > 0 &&
                Number(item.quantity) <= Number(item.minimum)
    ).length;

    document.getElementById("totalCount").textContent = total;
    document.getElementById("outStockCount").textContent = out;
    document.getElementById("lowStockCount").textContent = low;
    document.getElementById("inStockCount").textContent = total - low - out;
}

// DISPLAY MATERIALS
function renderMaterials() {
    const search = searchInput.value.toLowerCase().trim();
    const category = categoryFilter.value;

    const filtered = materials.filter(item => {
        const matchesSearch =
            item.id.toLowerCase().includes(search) ||
            item.name.toLowerCase().includes(search);

        const matchesCategory =
            category === "" || item.category === category;

        return matchesSearch && matchesCategory;
    });

    tableBody.innerHTML = "";

    filtered.forEach(item => {
        const status = getStatus(item);
        const row = document.createElement("tr");

        const values = [
            item.id,
            item.name,
            item.category,
            item.unit,
            item.quantity,
            item.minimum
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const statusCell = document.createElement("td");
        const statusBadge = document.createElement("span");

        statusBadge.className = `stock-status ${status.className}`;
        statusBadge.textContent = status.label;

        statusCell.appendChild(statusBadge);
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");

        const editButton = document.createElement("button");
        editButton.className = "action-btn edit-btn";
        editButton.textContent = "Edit";
        editButton.addEventListener("click", () => editMaterial(item.id));

        const deleteButton = document.createElement("button");
        deleteButton.className = "action-btn delete-btn";
        deleteButton.textContent = "Delete";
        deleteButton.addEventListener("click", () => deleteMaterial(item.id));

        actionCell.append(editButton, deleteButton);
        row.appendChild(actionCell);

        tableBody.appendChild(row);
    });

    document.getElementById("emptyMessage").hidden =
        filtered.length !== 0;

    document.getElementById("recordCount").textContent =
        `Showing ${filtered.length} of ${materials.length} materials`;

    updateStatistics();
}

// MODAL CONTROLS
function openModal() {
    modal.classList.add("show");
}

function closeModal() {
    modal.classList.remove("show");
    materialForm.reset();

    document.getElementById("editId").value = "";
    document.getElementById("modalTitle").textContent = "Add New Material";
}

// ADD MATERIAL BUTTON
document.getElementById("addMaterialBtn").addEventListener("click", () => {
    closeModal();
    openModal();
});

// CLOSE BUTTONS
document.getElementById("closeModal").addEventListener("click", closeModal);
document.getElementById("cancelModal").addEventListener("click", closeModal);

modal.addEventListener("click", event => {
    if (event.target === modal) closeModal();
});

// ADD / UPDATE MATERIAL
materialForm.addEventListener("submit", async event => {
    event.preventDefault();

    const id = document.getElementById("materialId").value.trim();
    const editId = document.getElementById("editId").value;

    const name = document.getElementById("materialName").value.trim();
    const category = document.getElementById("materialCategory").value;
    const unit = document.getElementById("materialUnit").value;
    const quantity = Number(document.getElementById("availableQty").value);
    const minimum = Number(document.getElementById("minimumStock").value);

    if (!id || !name || !category || !unit ||
        !Number.isFinite(quantity) || !Number.isFinite(minimum) ||
        quantity < 0 || minimum < 0) {
        showToast("Please enter valid material details.");
        return;
    }

    const duplicate = materials.some(item =>
        item.id.toLowerCase() === id.toLowerCase() &&
        item.id !== editId
    );

    if (duplicate) {
        showToast("Material ID already exists!");
        return;
    }

    const material = {
        id,
        name,
        category,
        unit,
        quantity,
        minimum
    };

    try {
        if (editId) {
            await apiRequest(
                API_URL + encodeURIComponent(editId),
                {
                    method: "PUT",
                    body: JSON.stringify(material)
                }
            );

            showToast("Material updated successfully!");
        } else {
            await apiRequest(API_URL, {
                method: "POST",
                body: JSON.stringify(material)
            });

            showToast("Material added successfully!");
        }

        await loadMaterials();
        closeModal();

    } catch (error) {
        console.error("Saving material failed:", error);
        showToast(error.message);
    }
});

// EDIT MATERIAL
function editMaterial(id) {
    const item = materials.find(material => material.id === id);

    if (!item) return;

    document.getElementById("editId").value = item.id;
    document.getElementById("materialId").value = item.id;
    document.getElementById("materialName").value = item.name;
    document.getElementById("materialCategory").value = item.category;
    document.getElementById("materialUnit").value = item.unit;
    document.getElementById("availableQty").value = item.quantity;
    document.getElementById("minimumStock").value = item.minimum;

    document.getElementById("modalTitle").textContent = "Edit Material";

    openModal();
}

// DELETE MATERIAL
async function deleteMaterial(id) {
    const confirmed = confirm(
        `Are you sure you want to delete ${id}?`
    );

    if (!confirmed) return;

    try {
        await apiRequest(
            API_URL + encodeURIComponent(id),
            { method: "DELETE" }
        );

        showToast("Material deleted successfully!");
        await loadMaterials();

    } catch (error) {
        console.error("Deleting material failed:", error);
        showToast(error.message);
    }
}

// SEARCH AND FILTER
searchInput.addEventListener("input", renderMaterials);
categoryFilter.addEventListener("change", renderMaterials);

// NOTIFICATION
let toastTimer;

function showToast(message) {
    const toast = document.getElementById("toast");

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2500);
}

// INITIALIZE PAGE
loadMaterials();

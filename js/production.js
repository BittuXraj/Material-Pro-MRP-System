
const API = "https://sunny-stillness-production.up.railway.app/api/production/";
const PRODUCTS_API = "https://sunny-stillness-production.up.railway.app/api/products/";

let orders = [];
let products = [];
let editingOrderId = null;

const $ = (id) => document.getElementById(id);

const form = $("productionForm");
const modal = $("productionModal");
const tableBody = $("productionTableBody");
const productSelect = $("productSelect");
const quantityInput = $("productionQuantity");
const materialPreview = $("materialPreview");

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function showToast(message) {
    const toast = $("productionToast");
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 2500);
}

async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        const error = new Error(data.message || "API request failed.");
        error.data = data;
        error.status = response.status;
        throw error;
    }

    return data;
}

async function loadData() {
    try {
        const [orderData, productData] = await Promise.all([
            apiRequest(API),
            apiRequest(PRODUCTS_API)
        ]);

        orders = orderData.map(order => ({
            id: order.id,
            productId: order.product_id,
            productName: order.product_name,
            quantity: Number(order.quantity),
            startDate: order.start_date,
            dueDate: order.due_date,
            status: order.status,
            materialCheck: order.material_check
        }));

        products = productData;

        populateProductSelects();
        renderOrders();

    } catch (error) {
        console.error("Production loading error:", error);
        showToast("Unable to load production data. Check backend.");
    }
}

function populateProductSelects(selectedId = "") {
    productSelect.innerHTML =
        '<option value="">Choose a product</option>';

    products.forEach(product => {
        const option = document.createElement("option");
        option.value = product.id;
        option.textContent = `${product.name} (${product.id})`;

        if (product.id === selectedId) {
            option.selected = true;
        }

        productSelect.appendChild(option);
    });
}

function updateStats() {
    $("totalOrders").textContent = orders.length;

    $("plannedOrders").textContent =
        orders.filter(order => order.status === "Planned").length;

    $("inProgressOrders").textContent =
        orders.filter(order => order.status === "In Progress").length;

    $("completedOrders").textContent =
        orders.filter(order => order.status === "Completed").length;
}

function getStatusClass(status) {
    return {
        "Planned": "status-planned",
        "In Progress": "status-in-progress",
        "Completed": "status-completed"
    }[status] || "status-planned";
}

function getMaterialBadge(order) {
    const status = order.materialCheck;

    if (status === "No BOM") {
        return '<span class="material-badge material-no-bom">No BOM</span>';
    }

    if (status === "Shortage") {
        return '<span class="material-badge material-shortage">Shortage</span>';
    }

    return '<span class="material-badge material-ready">Available</span>';
}

function renderOrders() {
    const search = $("searchOrder").value.toLowerCase().trim();
    const filter = $("statusFilter").value;

    const filteredOrders = orders.filter(order => {
        const matchesSearch =
            String(order.id).toLowerCase().includes(search) ||
            String(order.productName).toLowerCase().includes(search);

        const matchesStatus =
            filter === "all" || order.status === filter;

        return matchesSearch && matchesStatus;
    });

    tableBody.innerHTML = "";

    $("emptyState").style.display =
        filteredOrders.length ? "none" : "block";

    filteredOrders.forEach(order => {
        const row = document.createElement("tr");

        row.innerHTML = `
            <td class="order-id">${escapeHTML(order.id)}</td>
            <td>${escapeHTML(order.productName)}</td>
            <td>${order.quantity}</td>
            <td>${escapeHTML(order.startDate)}</td>
            <td>${escapeHTML(order.dueDate)}</td>
            <td>${getMaterialBadge(order)}</td>
            <td>
                <span class="status-badge ${getStatusClass(order.status)}">
                    ${escapeHTML(order.status)}
                </span>
            </td>
            <td>
                <div class="action-buttons">
                    <button class="action-btn"
                        data-action="edit"
                        data-id="${escapeHTML(order.id)}">Edit</button>

                    <button class="action-btn delete"
                        data-action="delete"
                        data-id="${escapeHTML(order.id)}">Delete</button>
                </div>
            </td>
        `;

        tableBody.appendChild(row);
    });

    updateStats();
}

async function updateMaterialPreview() {
    const productId = productSelect.value;
    const quantity = Number(quantityInput.value);

    if (!productId || !quantity || quantity <= 0) {
        materialPreview.textContent =
            "Select a product and quantity to check material requirements.";
        return;
    }

    materialPreview.textContent = "Checking material availability...";

    try {
        const result = await apiRequest(
            `${API}check-materials/${encodeURIComponent(productId)}?quantity=${encodeURIComponent(quantity)}`
        );

        if (!result.has_bom) {
            materialPreview.innerHTML =
                "<strong>No BOM found.</strong> Create a Bill of Materials for this product before planning production.";
            return;
        }

        let html = `<strong>Material requirement for ${quantity} units</strong><br>`;

        result.components.forEach(item => {
            html += `${escapeHTML(item.material_name)}: ${item.required_quantity} required / ${item.available_quantity} available<br>`;
        });

        if (result.can_produce) {
            html += '<span class="preview-ready">All required materials are available.</span>';
        } else {
            html += '<span class="preview-shortage">Material shortage detected. Review inventory before production.</span>';
        }

        materialPreview.innerHTML = html;

    } catch (error) {
        console.error(error);
        materialPreview.textContent =
            error.message || "Unable to check material availability.";
    }
}

function openModal(order = null) {
    form.reset();
    editingOrderId = order ? order.id : null;

    populateProductSelects(order?.productId || "");

    $("modalTitle").textContent = order
        ? "Edit Production Order"
        : "Create Production Order";

    $("saveOrderBtn").textContent = order
        ? "Update Order"
        : "Create Order";

    if (order) {
        quantityInput.value = order.quantity;
        $("startDate").value = order.startDate;
        $("dueDate").value = order.dueDate;
        $("orderStatus").value = order.status;
    } else {
        $("orderStatus").value = "Planned";
    }

    updateMaterialPreview();
    modal.classList.add("show");
}

function closeModal() {
    modal.classList.remove("show");
    form.reset();
    editingOrderId = null;
}

async function saveOrder(event) {
    event.preventDefault();

    const productId = productSelect.value;
    const quantity = Number(quantityInput.value);
    const startDate = $("startDate").value;
    const dueDate = $("dueDate").value;
    const status = $("orderStatus").value;

    if (!productId) {
        showToast("Please select a product.");
        return;
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
        showToast("Enter a valid production quantity.");
        return;
    }

    if (!startDate || !dueDate || dueDate < startDate) {
        showToast("Please enter valid production dates.");
        return;
    }

    const payload = {
        product_id: productId,
        quantity,
        start_date: startDate,
        due_date: dueDate,
        status
    };

    const saveButton = $("saveOrderBtn");
    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
        if (editingOrderId) {
            await apiRequest(
                `${API}${encodeURIComponent(editingOrderId)}`,
                {
                    method: "PUT",
                    body: JSON.stringify(payload)
                }
            );

            showToast("Production order updated successfully.");

        } else {
            const result = await apiRequest(API, {
                method: "POST",
                body: JSON.stringify(payload)
            });

            showToast(`Production order ${result.id} created.`);
        }

        closeModal();
        await loadData();

    } catch (error) {
        console.error("Save error:", error);

        if (error.data?.material_check?.components) {
            const shortages = error.data.material_check.components
                .filter(item => item.shortage > 0)
                .map(item =>
                    `${item.material_name}: shortage ${item.shortage} ${item.unit}`
                );

            showToast(shortages.join("; ") || error.message);
        } else {
            showToast(error.message);
        }

    } finally {
        saveButton.disabled = false;
        saveButton.textContent = editingOrderId
            ? "Update Order"
            : "Create Order";
    }
}

async function deleteOrder(id) {
    if (!confirm(`Delete production order ${id}?`)) return;

    try {
        await apiRequest(`${API}${encodeURIComponent(id)}`, {
            method: "DELETE"
        });

        showToast("Production order deleted successfully.");
        await loadData();

    } catch (error) {
        console.error(error);
        showToast(error.message);
    }
}

tableBody.addEventListener("click", function(event) {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const id = button.dataset.id;
    const order = orders.find(item => item.id === id);

    if (!order) return;

    if (button.dataset.action === "edit") {
        openModal(order);
    }

    if (button.dataset.action === "delete") {
        deleteOrder(id);
    }
});

$("openModalBtn").addEventListener("click", () => openModal());
$("closeModalBtn").addEventListener("click", closeModal);
$("cancelModalBtn").addEventListener("click", closeModal);

modal.addEventListener("click", event => {
    if (event.target === modal) closeModal();
});

form.addEventListener("submit", saveOrder);

productSelect.addEventListener("change", updateMaterialPreview);
quantityInput.addEventListener("input", updateMaterialPreview);

$("searchOrder").addEventListener("input", renderOrders);
$("statusFilter").addEventListener("change", renderOrders);

loadData();

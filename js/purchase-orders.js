
const API = "https://sunny-stillness-production.up.railway.app/api/purchase-orders";

let purchaseOrders = [];
let suppliers = [];
let materials = [];
let editingPOId = null;

const $ = id => document.getElementById(id);

const poForm = $("poForm");
const poModal = $("poModal");
const poTableBody = $("poTableBody");

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function showPOToast(message) {
    const toast = $("poToast");
    toast.textContent = message;
    toast.classList.add("show");
    setTimeout(() => toast.classList.remove("show"), 2500);
}

function formatCurrency(amount) {
    return Number(amount || 0).toLocaleString("en-IN", {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    });
}

async function apiRequest(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong");
    }

    return data;
}

async function loadPurchaseOrderData() {
    try {
        const [orderData, optionData] = await Promise.all([
            apiRequest(`${API}/`),
            apiRequest(`${API}/options`)
        ]);

        purchaseOrders = orderData.purchase_orders || [];
        suppliers = optionData.suppliers || [];
        materials = optionData.materials || [];

        renderPurchaseOrders();
        populatePOSelects();

    } catch (error) {
        console.error(error);
        showPOToast(error.message);
    }
}

function populatePOSelects(selectedSupplierId = "", selectedMaterialId = "") {
    $("poSupplier").innerHTML =
        '<option value="">Choose supplier</option>';

    $("poMaterial").innerHTML =
        '<option value="">Choose material</option>';

    suppliers.forEach(supplier => {
        const option = document.createElement("option");
        option.value = supplier.id;
        option.textContent = supplier.name +
            (supplier.status === "Inactive" ? " (Inactive)" : "");

        option.disabled = supplier.status !== "Active" &&
            String(supplier.id) !== String(selectedSupplierId);

        $("poSupplier").appendChild(option);
    });

    $("poSupplier").value = selectedSupplierId;

    materials.forEach(material => {
        const option = document.createElement("option");
        option.value = material.id;
        option.textContent = `${material.name} (${material.id})`;
        $("poMaterial").appendChild(option);
    });

    $("poMaterial").value = selectedMaterialId;
}

function updateTotalPreview() {
    const quantity = Number($("poQuantity").value) || 0;
    const price = Number($("poUnitPrice").value) || 0;

    $("poTotalPreview").textContent =
        formatCurrency(quantity * price);
}

function updatePOStats() {
    const pending = purchaseOrders.filter(order =>
        ["Draft", "Ordered", "Partially Received"].includes(order.status)
    );

    const received = purchaseOrders.filter(order =>
        order.status === "Received"
    );

    const totalValue = purchaseOrders.reduce(
        (sum, order) => sum + Number(order.totalAmount || 0),
        0
    );

    $("totalPOs").textContent = purchaseOrders.length;
    $("pendingPOs").textContent = pending.length;
    $("receivedPOs").textContent = received.length;
    $("totalPOValue").textContent = formatCurrency(totalValue);
}

function getStatusClass(status) {
    return {
        "Draft": "draft",
        "Ordered": "ordered",
        "Partially Received": "partially-received",
        "Received": "received",
        "Cancelled": "cancelled"
    }[status] || "draft";
}

function renderPurchaseOrders() {
    const search = $("poSearch").value.toLowerCase().trim();
    const statusFilter = $("poStatusFilter").value;

    const filtered = purchaseOrders.filter(order => {
        const searchable = [
            order.id,
            order.supplierName,
            order.materialName,
            order.reference
        ].join(" ").toLowerCase();

        return searchable.includes(search) &&
            (statusFilter === "all" || order.status === statusFilter);
    });

    poTableBody.innerHTML = "";

    $("poEmpty").style.display =
        filtered.length ? "none" : "block";

    filtered.forEach(order => {
        const row = document.createElement("tr");

        const canReceive = ["Ordered", "Partially Received"]
            .includes(order.status);

        const canEdit = !Number(order.receivedQuantity) &&
            !["Received", "Partially Received"].includes(order.status);

        const canDelete = !Number(order.receivedQuantity) &&
            !["Received", "Partially Received"].includes(order.status);

        row.innerHTML = `
            <td class="po-number">${escapeHTML(order.id)}</td>
            <td>${escapeHTML(order.supplierName)}</td>
            <td>${escapeHTML(order.materialName)}</td>
            <td>
                ${Number(order.quantity).toLocaleString("en-IN")}
                <small>Received: ${Number(order.receivedQuantity || 0)}</small>
            </td>
            <td>${formatCurrency(order.unitPrice)}</td>
            <td><strong>${formatCurrency(order.totalAmount)}</strong></td>
            <td>${escapeHTML(order.orderDate)}</td>
            <td>${escapeHTML(order.deliveryDate)}</td>
            <td>
                <span class="po-status ${getStatusClass(order.status)}">
                    ${escapeHTML(order.status)}
                </span>
            </td>
            <td>
                <div class="po-actions">
                    ${canEdit ? `
                        <button class="po-action-btn"
                            data-action="edit"
                            data-id="${escapeHTML(order.id)}">
                            Edit
                        </button>` : ""}

                    ${canReceive ? `
                        <button class="po-action-btn"
                            data-action="receive"
                            data-id="${escapeHTML(order.id)}">
                            Receive
                        </button>` : ""}

                    ${canDelete ? `
                        <button class="po-action-btn delete"
                            data-action="delete"
                            data-id="${escapeHTML(order.id)}">
                            Delete
                        </button>` : ""}
                </div>
            </td>
        `;

        poTableBody.appendChild(row);
    });

    updatePOStats();
}

function openPOModal(order = null) {
    poForm.reset();
    editingPOId = order ? order.id : null;

    populatePOSelects(
        order?.supplierId || "",
        order?.materialId || ""
    );

    $("poModalTitle").textContent = order
        ? "Edit Purchase Order"
        : "Create Purchase Order";

    $("savePoBtn").textContent = order
        ? "Update Purchase Order"
        : "Create Purchase Order";

    if (order) {
        $("poQuantity").value = order.quantity;
        $("poUnitPrice").value = order.unitPrice;
        $("poOrderDate").value = order.orderDate;
        $("poDeliveryDate").value = order.deliveryDate;
        $("poStatus").value = order.status;
        $("poReference").value = order.reference || "";
        $("poNotes").value = order.notes || "";
    } else {
        const today = new Date().toLocaleDateString("en-CA");

        $("poOrderDate").value = today;
        $("poDeliveryDate").value = today;
        $("poStatus").value = "Draft";
    }

    updateTotalPreview();
    poModal.classList.add("show");
}

function closePOModal() {
    poModal.classList.remove("show");
    poForm.reset();
    editingPOId = null;
}

poForm.addEventListener("submit", async event => {
    event.preventDefault();

    const supplierId = $("poSupplier").value;
    const materialId = $("poMaterial").value;

    const quantity = Number($("poQuantity").value);
    const unitPrice = Number($("poUnitPrice").value);
    const orderDate = $("poOrderDate").value;
    const deliveryDate = $("poDeliveryDate").value;

    if (!Number.isInteger(quantity) || quantity < 1) {
        showPOToast("Enter a valid order quantity.");
        return;
    }

    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
        showPOToast("Enter a valid unit price.");
        return;
    }

    if (deliveryDate < orderDate) {
        showPOToast("Delivery date cannot be earlier than order date.");
        return;
    }

    const poData = {
        supplier_id: supplierId,
        material_id: materialId,
        quantity,
        unit_price: unitPrice,
        order_date: orderDate,
        delivery_date: deliveryDate,
        status: $("poStatus").value,
        reference: $("poReference").value.trim(),
        notes: $("poNotes").value.trim()
    };

    try {
        const url = editingPOId
            ? `${API}/${encodeURIComponent(editingPOId)}`
            : `${API}/`;

        const method = editingPOId ? "PUT" : "POST";

        const result = await apiRequest(url, {
            method,
            body: JSON.stringify(poData)
        });

        showPOToast(result.message);
        closePOModal();
        await loadPurchaseOrderData();

    } catch (error) {
        showPOToast(error.message);
    }
});

poTableBody.addEventListener("click", async event => {
    const button = event.target.closest("button[data-action]");
    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    const order = purchaseOrders.find(item => item.id === id);
    if (!order) return;

    if (action === "edit") {
        openPOModal(order);
    }

    if (action === "delete") {
        if (!confirm(`Delete purchase order ${id}?`)) return;

        try {
            const result = await apiRequest(
                `${API}/${encodeURIComponent(id)}`,
                { method: "DELETE" }
            );

            showPOToast(result.message);
            await loadPurchaseOrderData();

        } catch (error) {
            showPOToast(error.message);
        }
    }

    if (action === "receive") {
        const remaining = Number(order.quantity) -
            Number(order.receivedQuantity || 0);

        const input = prompt(
            `Order: ${id}\nRemaining quantity: ${remaining}\n\nEnter quantity received now:`
        );

        if (input === null) return;

        const receivedQuantity = Number(input);

        if (!Number.isInteger(receivedQuantity) ||
            receivedQuantity <= 0) {
            showPOToast("Enter a valid whole number.");
            return;
        }

        try {
            const result = await apiRequest(
                `${API}/${encodeURIComponent(id)}/receive`,
                {
                    method: "POST",
                    body: JSON.stringify({
                        quantity: receivedQuantity
                    })
                }
            );

            showPOToast(result.message);
            await loadPurchaseOrderData();

        } catch (error) {
            showPOToast(error.message);
        }
    }
});

function exportPOCSV() {
    if (!purchaseOrders.length) {
        showPOToast("There are no purchase orders to export.");
        return;
    }

    const headers = [
        "PO Number",
        "Supplier",
        "Material",
        "Quantity",
        "Received Quantity",
        "Unit Price",
        "Total Amount",
        "Order Date",
        "Expected Delivery",
        "Status",
        "Supplier Reference",
        "Notes"
    ];

    const rows = purchaseOrders.map(order => [
        order.id,
        order.supplierName,
        order.materialName,
        order.quantity,
        order.receivedQuantity,
        order.unitPrice,
        order.totalAmount,
        order.orderDate,
        order.deliveryDate,
        order.status,
        order.reference,
        order.notes
    ]);

    const csv = [headers, ...rows].map(row =>
        row.map(value =>
            `"${String(value ?? "").replace(/"/g, '""')}"`
        ).join(",")
    ).join("\r\n");

    const blob = new Blob(["\uFEFF" + csv], {
        type: "text/csv;charset=utf-8;"
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "Material-Pro-Purchase-Orders.csv";
    link.click();

    URL.revokeObjectURL(url);
    showPOToast("Purchase order report exported.");
}

$("addPoBtn").addEventListener("click", () => {
    if (!suppliers.some(supplier => supplier.status === "Active")) {
        showPOToast("Add an active supplier first.");
        return;
    }

    if (!materials.length) {
        showPOToast("Add a material first.");
        return;
    }

    openPOModal();
});

$("closePoModal").addEventListener("click", closePOModal);
$("cancelPoBtn").addEventListener("click", closePOModal);

poModal.addEventListener("click", event => {
    if (event.target === poModal) closePOModal();
});

$("poQuantity").addEventListener("input", updateTotalPreview);
$("poUnitPrice").addEventListener("input", updateTotalPreview);

$("poSearch").addEventListener("input", renderPurchaseOrders);
$("poStatusFilter").addEventListener("change", renderPurchaseOrders);
$("exportPOBtn").addEventListener("click", exportPOCSV);

loadPurchaseOrderData();

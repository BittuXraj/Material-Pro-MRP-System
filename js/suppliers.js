
const SUPPLIER_API = "https://sunny-stillness-production.up.railway.app/api/suppliers/";

let suppliers = [];
let editingSupplierId = null;

const $ = id => document.getElementById(id);

const supplierForm = $("supplierForm");
const supplierModal = $("supplierModal");
const supplierTableBody = $("supplierTableBody");

function escapeHTML(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function showSupplierToast(message) {
    const toast = $("supplierToast");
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
        throw new Error(data.message || "API request failed.");
    }

    return data;
}

async function loadSuppliers() {
    try {
        suppliers = await apiRequest(SUPPLIER_API);
        renderSuppliers();
    } catch (error) {
        console.error("Supplier loading error:", error);
        showSupplierToast(error.message || "Unable to load suppliers.");
    }
}

function generateSupplierId() {
    const nextNumber = suppliers.reduce((max, supplier) => {
        const number = Number(
            String(supplier.id).replace("SUP-", "")
        );

        return Number.isFinite(number)
            ? Math.max(max, number)
            : max;
    }, 0) + 1;

    return `SUP-${String(nextNumber).padStart(3, "0")}`;
}

function updateSupplierStats() {
    $("totalSuppliers").textContent = suppliers.length;

    $("activeSuppliers").textContent =
        suppliers.filter(s => s.status === "Active").length;

    $("inactiveSuppliers").textContent =
        suppliers.filter(s => s.status === "Inactive").length;
}

function renderSuppliers() {
    const search = $("supplierSearch").value.toLowerCase().trim();
    const statusFilter = $("supplierStatusFilter").value;

    const filtered = suppliers.filter(supplier => {
        const searchableText = [
            supplier.id,
            supplier.name,
            supplier.contactPerson,
            supplier.email,
            supplier.phone,
            supplier.suppliedMaterials
        ].join(" ").toLowerCase();

        const matchesSearch = searchableText.includes(search);

        const matchesStatus =
            statusFilter === "all" ||
            supplier.status === statusFilter;

        return matchesSearch && matchesStatus;
    });

    supplierTableBody.innerHTML = "";

    $("supplierEmpty").style.display =
        filtered.length ? "none" : "block";

    filtered.forEach(supplier => {
        const row = document.createElement("tr");

        row.innerHTML = `
            <td class="supplier-id">${escapeHTML(supplier.id)}</td>
            <td>${escapeHTML(supplier.name)}</td>
            <td>${escapeHTML(supplier.contactPerson)}</td>
            <td>${escapeHTML(supplier.email)}</td>
            <td>${escapeHTML(supplier.phone)}</td>
            <td>${Number(supplier.leadTime)} days</td>
            <td>
                <span class="supplier-status ${
                    supplier.status === "Active" ? "active" : "inactive"
                }">
                    ${escapeHTML(supplier.status)}
                </span>
            </td>
            <td>
                <div class="supplier-actions">
                    <button class="supplier-action-btn"
                        data-action="edit"
                        data-id="${escapeHTML(supplier.id)}">
                        Edit
                    </button>

                    <button class="supplier-action-btn delete"
                        data-action="delete"
                        data-id="${escapeHTML(supplier.id)}">
                        Delete
                    </button>
                </div>
            </td>
        `;

        supplierTableBody.appendChild(row);
    });

    updateSupplierStats();
}

function openSupplierModal(supplier = null) {
    supplierForm.reset();

    editingSupplierId = supplier ? supplier.id : null;

    $("supplierModalTitle").textContent = supplier
        ? "Edit Supplier"
        : "Add New Supplier";

    $("saveSupplierBtn").textContent = supplier
        ? "Update Supplier"
        : "Save Supplier";

    if (supplier) {
        $("supplierName").value = supplier.name;
        $("contactPerson").value = supplier.contactPerson;
        $("supplierEmail").value = supplier.email;
        $("supplierPhone").value = supplier.phone;
        $("leadTime").value = supplier.leadTime;
        $("supplierStatus").value = supplier.status;
        $("suppliedMaterials").value = supplier.suppliedMaterials || "";
        $("supplierAddress").value = supplier.address || "";
    } else {
        $("supplierStatus").value = "Active";
    }

    supplierModal.classList.add("show");
}

function closeSupplierModal() {
    supplierModal.classList.remove("show");
    supplierForm.reset();
    editingSupplierId = null;
}

supplierForm.addEventListener("submit", async event => {
    event.preventDefault();

    const name = $("supplierName").value.trim();
    const contactPerson = $("contactPerson").value.trim();
    const email = $("supplierEmail").value.trim().toLowerCase();
    const phone = $("supplierPhone").value.trim();
    const leadTime = Number($("leadTime").value);

    if (!name || !contactPerson || !email || !phone) {
        showSupplierToast("Please fill in all required fields.");
        return;
    }

    if (!Number.isInteger(leadTime) || leadTime < 0) {
        showSupplierToast("Enter a valid delivery lead time.");
        return;
    }

    const duplicateEmail = suppliers.some(supplier =>
        supplier.email.toLowerCase() === email &&
        supplier.id !== editingSupplierId
    );

    if (duplicateEmail) {
        showSupplierToast("This email is already registered.");
        return;
    }

    const supplierData = {
        id: editingSupplierId || generateSupplierId(),
        name,
        contactPerson,
        email,
        phone,
        leadTime,
        status: $("supplierStatus").value,
        suppliedMaterials: $("suppliedMaterials").value.trim(),
        address: $("supplierAddress").value.trim()
    };

    const saveButton = $("saveSupplierBtn");
    saveButton.disabled = true;

    try {
        if (editingSupplierId) {
            await apiRequest(
                SUPPLIER_API + encodeURIComponent(editingSupplierId),
                {
                    method: "PUT",
                    body: JSON.stringify(supplierData)
                }
            );

            showSupplierToast("Supplier updated successfully.");
        } else {
            await apiRequest(SUPPLIER_API, {
                method: "POST",
                body: JSON.stringify(supplierData)
            });

            showSupplierToast("Supplier added successfully.");
        }

        closeSupplierModal();
        await loadSuppliers();

    } catch (error) {
        console.error("Supplier save error:", error);
        showSupplierToast(error.message || "Unable to save supplier.");
    } finally {
        saveButton.disabled = false;
    }
});

supplierTableBody.addEventListener("click", async event => {
    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    const supplier = suppliers.find(item => item.id === id);

    if (!supplier) return;

    if (action === "edit") {
        openSupplierModal(supplier);
    }

    if (action === "delete") {
        if (!confirm(`Delete supplier ${supplier.name}?`)) return;

        try {
            await apiRequest(
                SUPPLIER_API + encodeURIComponent(id),
                { method: "DELETE" }
            );

            showSupplierToast("Supplier deleted successfully.");
            await loadSuppliers();

        } catch (error) {
            console.error("Supplier delete error:", error);
            showSupplierToast(error.message || "Unable to delete supplier.");
        }
    }
});

$("addSupplierBtn").addEventListener("click", () => {
    openSupplierModal();
});

$("closeSupplierModal").addEventListener("click", closeSupplierModal);
$("cancelSupplierBtn").addEventListener("click", closeSupplierModal);

supplierModal.addEventListener("click", event => {
    if (event.target === supplierModal) {
        closeSupplierModal();
    }
});

$("supplierSearch").addEventListener("input", renderSuppliers);
$("supplierStatusFilter").addEventListener("change", renderSuppliers);

loadSuppliers();

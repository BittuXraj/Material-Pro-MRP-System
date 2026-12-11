
/* MATERIAL PRO - BILL OF MATERIALS */

const BOM_API = "https://sunny-stillness-production.up.railway.app/api/bom/";
const PRODUCTS_API = "https://sunny-stillness-production.up.railway.app/api/products/";
const MATERIALS_API = "https://sunny-stillness-production.up.railway.app/api/materials/";

let products = [];
let materials = [];
let boms = [];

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
        throw new Error(result.error || `Request failed: ${response.status}`);
    }

    return result;
}

// LOAD ALL DATA FROM MYSQL
async function loadBomData() {
    try {
        const [productData, materialData, bomData] = await Promise.all([
            apiRequest(PRODUCTS_API),
            apiRequest(MATERIALS_API),
            apiRequest(BOM_API)
        ]);

        products = productData;
        materials = materialData;

        // Convert API response to existing frontend structure
        boms = bomData.map(bom => ({
            id: bom.id,
            productId: bom.product_id,
            createdAt: bom.created_at,
            updatedAt: bom.updated_at,
            components: bom.components.map(component => ({
                materialId: component.material_id,
                quantity: Number(component.quantity)
            }))
        }));

        populateProductSelects();
        renderBoms();

    } catch (error) {
        console.error("BOM loading error:", error);
        showBomToast("Unable to load BOM data. Check backend server.");
    }
}

// FIND PRODUCT
function getProduct(id) {
    return products.find(p => p.id === id);
}

// FIND MATERIAL
function getMaterial(id) {
    return materials.find(m => m.id === id);
}

// STOCK STATUS
function getBomStatus(bom) {
    const shortage = bom.components.some(component => {
        const material = getMaterial(component.materialId);

        if (!material) return true;

        return Number(material.quantity) < Number(component.quantity);
    });

    return shortage ? "Shortage" : "Ready";
}

// PRODUCT DROPDOWNS
function populateProductSelects() {
    const selects = [
        document.getElementById("bomProduct"),
        document.getElementById("previewProduct")
    ];

    selects.forEach(select => {
        const previousValue = select.value;

        select.innerHTML = '<option value="">Select Product</option>';

        products
            .filter(p => p.status !== "Inactive")
            .forEach(product => {
                const option = document.createElement("option");
                option.value = product.id;
                option.textContent = `${product.name} (${product.id})`;
                select.appendChild(option);
            });

        if ([...select.options].some(o => o.value === previousValue)) {
            select.value = previousValue;
        }
    });
}

// STATISTICS
function updateBomStats() {
    const linked = new Set(boms.map(b => b.productId)).size;

    const components = boms.reduce(
        (sum, bom) => sum + bom.components.length, 0
    );

    const shortages = boms.filter(
        bom => getBomStatus(bom) === "Shortage"
    ).length;

    document.getElementById("totalBoms").textContent = boms.length;
    document.getElementById("linkedProducts").textContent = linked;
    document.getElementById("totalComponents").textContent = components;
    document.getElementById("bomShortages").textContent = shortages;
}

// RENDER BOM TABLE
function renderBoms() {
    const search = document.getElementById("bomSearch")
        .value.toLowerCase().trim();

    const filtered = boms.filter(bom => {
        const product = getProduct(bom.productId);

        return (
            bom.id.toLowerCase().includes(search) ||
            bom.productId.toLowerCase().includes(search) ||
            (product && product.name.toLowerCase().includes(search))
        );
    });

    const tbody = document.getElementById("bomTableBody");
    tbody.innerHTML = "";

    filtered.forEach(bom => {
        const product = getProduct(bom.productId);
        const status = getBomStatus(bom);

        const row = document.createElement("tr");

        const values = [
            bom.id,
            bom.productId,
            product ? product.name : "Product unavailable",
            bom.components.length,
            new Date(bom.createdAt).toLocaleDateString("en-IN")
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const statusCell = document.createElement("td");
        const badge = document.createElement("span");

        badge.className = status === "Ready"
            ? "bom-status bom-status-ready"
            : "bom-status bom-status-shortage";

        badge.textContent = status;

        statusCell.appendChild(badge);
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");

        const edit = document.createElement("button");
        edit.className = "bom-action bom-edit";
        edit.textContent = "Edit";
        edit.addEventListener("click", () => editBom(bom.id));

        const remove = document.createElement("button");
        remove.className = "bom-action bom-delete";
        remove.textContent = "Delete";
        remove.addEventListener("click", () => deleteBom(bom.id));

        actionCell.append(edit, remove);
        row.appendChild(actionCell);

        tbody.appendChild(row);
    });

    document.getElementById("bomEmpty").hidden =
        filtered.length !== 0;

    document.getElementById("bomRecordCount").textContent =
        `Showing ${filtered.length} of ${boms.length} BOM records`;

    updateBomStats();
}

// ADD COMPONENT ROW
function addComponentRow(component = null) {
    const container = document.getElementById("componentRows");

    const row = document.createElement("div");
    row.className = "component-row";

    const select = document.createElement("select");
    select.required = true;
    select.className = "component-material";

    const defaultOption = document.createElement("option");
    defaultOption.value = "";
    defaultOption.textContent = "Select Material";
    select.appendChild(defaultOption);

    materials.forEach(material => {
        const option = document.createElement("option");
        option.value = material.id;
        option.textContent = `${material.name} (${material.id})`;
        select.appendChild(option);
    });

    const quantity = document.createElement("input");
    quantity.type = "number";
    quantity.min = "0.01";
    quantity.step = "0.01";
    quantity.required = true;
    quantity.placeholder = "Quantity";
    quantity.className = "component-quantity";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-component";
    remove.textContent = "Remove";

    remove.addEventListener("click", () => row.remove());

    if (component) {
        select.value = component.materialId;
        quantity.value = component.quantity;
    }

    row.append(select, quantity, remove);
    container.appendChild(row);
}

// RESET FORM
function resetBomForm() {
    const form = document.getElementById("bomForm");

    form.reset();
    form.dataset.editId = "";

    document.getElementById("componentRows").innerHTML = "";
    document.getElementById("bomProduct").disabled = false;
    document.getElementById("bomModalTitle").textContent =
        "Create New BOM";
}

// OPEN MODAL
function openBomModal() {
    resetBomForm();
    populateProductSelects();

    if (materials.length === 0 ||
        !products.some(p => p.status === "Active")) {
        showBomToast("Add active products and materials first.");
        return;
    }

    addComponentRow();

    document.getElementById("bomModal").classList.add("show");
}

// CLOSE MODAL
function closeBomModal() {
    document.getElementById("bomModal").classList.remove("show");
    resetBomForm();
}

// BUTTON EVENTS
document.getElementById("createBomBtn")
    .addEventListener("click", openBomModal);

document.getElementById("addComponentBtn")
    .addEventListener("click", () => addComponentRow());

document.getElementById("closeBomModal")
    .addEventListener("click", closeBomModal);

document.getElementById("cancelBom")
    .addEventListener("click", closeBomModal);

document.getElementById("bomModal")
    .addEventListener("click", event => {
        if (event.target.id === "bomModal") closeBomModal();
    });

// CREATE OR UPDATE BOM
document.getElementById("bomForm")
    .addEventListener("submit", async event => {
        event.preventDefault();

        const form = event.currentTarget;
        const productId = document.getElementById("bomProduct").value;
        const editId = form.dataset.editId;

        const rows = [
            ...document.querySelectorAll(".component-row")
        ];

        if (!productId) {
            showBomToast("Please select a finished product.");
            return;
        }

        if (rows.length === 0) {
            showBomToast("Add at least one component.");
            return;
        }

        const components = [];
        const usedMaterials = new Set();

        for (const row of rows) {
            const materialId = row.querySelector(
                ".component-material"
            ).value;

            const quantity = Number(row.querySelector(
                ".component-quantity"
            ).value);

            if (!materialId || !Number.isFinite(quantity) ||
                quantity <= 0) {
                showBomToast("Enter valid component details.");
                return;
            }

            if (!getMaterial(materialId)) {
                showBomToast("Selected material no longer exists.");
                return;
            }

            if (usedMaterials.has(materialId)) {
                showBomToast("Duplicate materials are not allowed.");
                return;
            }

            usedMaterials.add(materialId);

            components.push({
                material_id: materialId,
                quantity: quantity
            });
        }

        const duplicateProduct = boms.some(bom =>
            bom.productId === productId && bom.id !== editId
        );

        if (duplicateProduct) {
            showBomToast("This product already has a BOM.");
            return;
        }

        const payload = {
            product_id: productId,
            components: components
        };

        const submitButton = form.querySelector('[type="submit"]');
        if (submitButton) submitButton.disabled = true;

        try {
            if (editId) {
                await apiRequest(
                    BOM_API + encodeURIComponent(editId),
                    {
                        method: "PUT",
                        body: JSON.stringify(payload)
                    }
                );
            } else {
                await apiRequest(BOM_API, {
                    method: "POST",
                    body: JSON.stringify(payload)
                });
            }

            closeBomModal();
            await loadBomData();

            showBomToast(
                editId
                    ? "BOM updated successfully!"
                    : "New BOM created successfully!"
            );

        } catch (error) {
            console.error("BOM save error:", error);
            showBomToast(error.message || "Could not save BOM.");
        } finally {
            if (submitButton) submitButton.disabled = false;
        }
    });

// EDIT BOM
function editBom(id) {
    const bom = boms.find(b => b.id === id);
    if (!bom) return;

    resetBomForm();
    populateProductSelects();

    document.getElementById("bomProduct").value = bom.productId;
    document.getElementById("bomProduct").disabled = true;

    document.getElementById("bomModalTitle").textContent =
        "Edit Bill of Materials";

    document.getElementById("bomForm").dataset.editId = bom.id;

    bom.components.forEach(component => addComponentRow(component));

    document.getElementById("bomModal").classList.add("show");
}

// DELETE BOM
async function deleteBom(id) {
    const confirmed = confirm(
        "Are you sure you want to delete this BOM?"
    );

    if (!confirmed) return;

    try {
        await apiRequest(
            BOM_API + encodeURIComponent(id),
            { method: "DELETE" }
        );

        await loadBomData();
        showBomToast("BOM deleted successfully!");

    } catch (error) {
        console.error("BOM delete error:", error);
        showBomToast(error.message || "Could not delete BOM.");
    }
}

// SEARCH
document.getElementById("bomSearch")
    .addEventListener("input", renderBoms);

// MATERIAL REQUIREMENT CALCULATOR
async function calculateRequirements() {
    const productId = document.getElementById("previewProduct").value;

    const quantity = Number(
        document.getElementById("previewQuantity").value
    );

    if (!productId || !Number.isInteger(quantity) || quantity < 1) {
        showBomToast("Select a product and enter a valid quantity.");
        return;
    }

    try {
        const result = await apiRequest(
            BOM_API + "requirements/" +
            encodeURIComponent(productId) +
            "?quantity=" + quantity
        );

        const tbody = document.getElementById("requirementTableBody");
        tbody.innerHTML = "";

        result.components.forEach(component => {
            const row = document.createElement("tr");

            const values = [
                component.material_name,
                `${component.required_quantity} ${component.unit}`,
                `${component.available_quantity} ${component.unit}`,
                `${component.shortage} ${component.unit}`
            ];

            values.forEach((value, index) => {
                const cell = document.createElement("td");
                cell.textContent = value;

                if (index === 3 && component.shortage > 0) {
                    cell.className = "requirement-shortage";
                }

                row.appendChild(cell);
            });

            const statusCell = document.createElement("td");

            statusCell.textContent = component.status;

            statusCell.className = component.shortage > 0
                ? "requirement-shortage"
                : "requirement-available";

            row.appendChild(statusCell);
            tbody.appendChild(row);
        });

        document.getElementById("previewSummary").textContent =
            `${quantity} units · ${result.total_shortages} shortages`;

        document.getElementById("requirementResults").hidden = false;

    } catch (error) {
        console.error("Requirement calculation error:", error);
        document.getElementById("requirementResults").hidden = true;
        showBomToast(error.message || "Calculation failed.");
    }
}

document.getElementById("calculatePreview")
    .addEventListener("click", calculateRequirements);

// TOAST
let bomToastTimer;

function showBomToast(message) {
    const toast = document.getElementById("bomToast");

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(bomToastTimer);

    bomToastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2800);
}

// INITIALIZE
loadBomData();

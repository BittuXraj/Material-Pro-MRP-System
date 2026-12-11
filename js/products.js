
/* MATERIAL PRO - PRODUCT MANAGEMENT */

const PRODUCT_API = "https://sunny-stillness-production.up.railway.app/api/products/";

let products = [];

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

// LOAD PRODUCTS FROM MYSQL
async function loadProducts() {
    try {
        products = await apiRequest(PRODUCT_API);
        renderProducts();
    } catch (error) {
        console.error("Product loading error:", error);
        showProductToast("Unable to load products. Check backend server.");
    }
}

// UPDATE STATISTICS
function updateProductStats() {
    const active = products.filter(
        p => p.status === "Active"
    ).length;

    const categories = new Set(
        products.map(p => p.category)
    );

    document.getElementById("totalProducts").textContent =
        products.length;

    document.getElementById("activeProducts").textContent =
        active;

    document.getElementById("inactiveProducts").textContent =
        products.length - active;

    document.getElementById("totalCategories").textContent =
        categories.size;
}

// RENDER PRODUCTS
function renderProducts() {
    const search = document
        .getElementById("productSearch")
        .value.toLowerCase().trim();

    const category = document.getElementById(
        "productCategoryFilter"
    ).value;

    const status = document.getElementById(
        "productStatusFilter"
    ).value;

    const filtered = products.filter(product => {
        const matchesSearch =
            product.id.toLowerCase().includes(search) ||
            product.name.toLowerCase().includes(search);

        const matchesCategory =
            !category || product.category === category;

        const matchesStatus =
            !status || product.status === status;

        return matchesSearch && matchesCategory && matchesStatus;
    });

    const tbody = document.getElementById("productTableBody");
    tbody.innerHTML = "";

    filtered.forEach(product => {
        const row = document.createElement("tr");

        const values = [
            product.id,
            product.name,
            product.category,
            product.unit
        ];

        values.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value;
            row.appendChild(cell);
        });

        const priceCell = document.createElement("td");
        priceCell.className = "product-price";

        priceCell.textContent = Number(product.price).toLocaleString(
            "en-IN",
            {
                style: "currency",
                currency: "INR",
                maximumFractionDigits: 2
            }
        );

        row.appendChild(priceCell);

        const statusCell = document.createElement("td");
        const badge = document.createElement("span");

        badge.className = product.status === "Active"
            ? "product-status product-active"
            : "product-status product-inactive";

        badge.textContent = product.status;

        statusCell.appendChild(badge);
        row.appendChild(statusCell);

        const actionCell = document.createElement("td");

        const editButton = document.createElement("button");
        editButton.className = "product-action product-edit";
        editButton.textContent = "Edit";

        editButton.addEventListener("click", () => {
            editProduct(product.id);
        });

        const deleteButton = document.createElement("button");
        deleteButton.className = "product-action product-delete";
        deleteButton.textContent = "Delete";

        deleteButton.addEventListener("click", () => {
            deleteProduct(product.id);
        });

        actionCell.append(editButton, deleteButton);
        row.appendChild(actionCell);

        tbody.appendChild(row);
    });

    document.getElementById("productEmpty").hidden =
        filtered.length !== 0;

    document.getElementById("productRecordCount").textContent =
        `Showing ${filtered.length} of ${products.length} products`;

    updateProductStats();
}

// MODAL
const productModal = document.getElementById("productModal");
const productForm = document.getElementById("productForm");

function openProductModal() {
    productModal.classList.add("show");
}

function closeProductModal() {
    productModal.classList.remove("show");
    productForm.reset();

    document.getElementById("originalProductId").value = "";
    document.getElementById("productModalTitle").textContent =
        "Add New Product";
}

// ADD BUTTON
document.getElementById("addProductBtn").addEventListener("click", () => {
    closeProductModal();
    openProductModal();
});

// CLOSE BUTTONS
document.getElementById("closeProductModal")
    .addEventListener("click", closeProductModal);

document.getElementById("cancelProductModal")
    .addEventListener("click", closeProductModal);

productModal.addEventListener("click", event => {
    if (event.target === productModal) {
        closeProductModal();
    }
});

// ADD OR UPDATE PRODUCT
productForm.addEventListener("submit", async event => {
    event.preventDefault();

    const originalId = document.getElementById(
        "originalProductId"
    ).value;

    const id = document.getElementById("productId").value.trim();
    const name = document.getElementById("productName").value.trim();
    const category = document.getElementById("productCategory").value;
    const unit = document.getElementById("productUnit").value;
    const price = Number(document.getElementById("productPrice").value);
    const status = document.getElementById("productStatus").value;

    const description = document.getElementById(
        "productDescription"
    ).value.trim();

    if (!id || !name || !category || !unit ||
        !Number.isFinite(price) || price < 0) {
        showProductToast("Please enter valid product details.");
        return;
    }

    const duplicate = products.some(product =>
        product.id.toLowerCase() === id.toLowerCase() &&
        product.id !== originalId
    );

    if (duplicate) {
        showProductToast("Product ID already exists!");
        return;
    }

    const product = {
        id,
        name,
        category,
        unit,
        price,
        status,
        description
    };

    const submitButton = productForm.querySelector('[type="submit"]');

    if (submitButton) submitButton.disabled = true;

    try {
        if (originalId) {
            await apiRequest(
                PRODUCT_API + encodeURIComponent(originalId),
                {
                    method: "PUT",
                    body: JSON.stringify(product)
                }
            );

            showProductToast("Product updated successfully!");
        } else {
            await apiRequest(PRODUCT_API, {
                method: "POST",
                body: JSON.stringify(product)
            });

            showProductToast("Product added successfully!");
        }

        await loadProducts();
        closeProductModal();

    } catch (error) {
        console.error("Product save error:", error);
        showProductToast(error.message || "Could not save product.");
    } finally {
        if (submitButton) submitButton.disabled = false;
    }
});

// EDIT PRODUCT
function editProduct(id) {
    const product = products.find(p => p.id === id);

    if (!product) return;

    document.getElementById("originalProductId").value = product.id;
    document.getElementById("productId").value = product.id;
    document.getElementById("productName").value = product.name;
    document.getElementById("productCategory").value = product.category;
    document.getElementById("productUnit").value = product.unit;
    document.getElementById("productPrice").value = product.price;
    document.getElementById("productStatus").value = product.status;
    document.getElementById("productDescription").value =
        product.description || "";

    document.getElementById("productModalTitle").textContent =
        "Edit Product";

    openProductModal();
}

// DELETE PRODUCT
async function deleteProduct(id) {
    const product = products.find(p => p.id === id);

    if (!product) return;

    const confirmed = confirm(
        `Are you sure you want to delete ${product.name}?`
    );

    if (!confirmed) return;

    try {
        await apiRequest(
            PRODUCT_API + encodeURIComponent(id),
            { method: "DELETE" }
        );

        await loadProducts();
        showProductToast("Product deleted successfully!");

    } catch (error) {
        console.error("Product delete error:", error);
        showProductToast(error.message || "Could not delete product.");
    }
}

// SEARCH AND FILTER
document.getElementById("productSearch")
    .addEventListener("input", renderProducts);

document.getElementById("productCategoryFilter")
    .addEventListener("change", renderProducts);

document.getElementById("productStatusFilter")
    .addEventListener("change", renderProducts);

// TOAST
let productToastTimer;

function showProductToast(message) {
    const toast = document.getElementById("productToast");

    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(productToastTimer);

    productToastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2500);
}

// INITIALIZE
loadProducts();

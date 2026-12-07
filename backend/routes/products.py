
from flask import Blueprint, request, jsonify
from database.connection import get_db_connection
from mysql.connector import Error

products_bp = Blueprint("products", __name__)


def validate_product(data):
    required = ["id", "name", "category", "unit", "price", "status"]

    if not isinstance(data, dict):
        return "Invalid request data"

    for field in required:
        if field not in data or data[field] is None:
            return f"{field} is required"

    for field in ["id", "name", "category", "unit"]:
        if not isinstance(data[field], str) or not data[field].strip():
            return f"{field} must be a non-empty string"

    if data["status"] not in ["Active", "Inactive"]:
        return "Status must be Active or Inactive"

    try:
        price = float(data["price"])
    except (ValueError, TypeError):
        return "Price must be a number"

    if not 0 <= price <= 9999999999.99:
        return "Price must be a valid non-negative amount"

    if data.get("description") is not None and not isinstance(data["description"], str):
        return "Description must be text"

    return None


# GET ALL PRODUCTS
@products_bp.route("/", methods=["GET"])
def get_products():
    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT id, name, category, unit, price,
                   status, description
            FROM products
            ORDER BY id
        """)

        products = cursor.fetchall()

        for product in products:
            product["price"] = float(product["price"])

        return jsonify(products), 200

    except Error:
        return jsonify({"error": "Could not fetch products"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# ADD PRODUCT
@products_bp.route("/", methods=["POST"])
def add_product():
    data = request.get_json(silent=True)
    error = validate_product(data)

    if error:
        return jsonify({"error": error}), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute("""
            INSERT INTO products
            (id, name, category, unit, price, status, description)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
        """, (
            data["id"].strip(),
            data["name"].strip(),
            data["category"].strip(),
            data["unit"].strip(),
            data["price"],
            data["status"],
            data.get("description", "").strip()
        ))

        connection.commit()

        return jsonify({
            "message": "Product added successfully",
            "id": data["id"]
        }), 201

    except Error as error:
        connection.rollback()

        if error.errno == 1062:
            return jsonify({"error": "Product ID already exists"}), 409

        return jsonify({"error": "Could not add product"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# UPDATE PRODUCT
@products_bp.route("/<string:product_id>", methods=["PUT"])
def update_product(product_id):
    data = request.get_json(silent=True)
    error = validate_product(data)

    if error:
        return jsonify({"error": error}), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute("""
            UPDATE products
            SET id=%s, name=%s, category=%s, unit=%s,
                price=%s, status=%s, description=%s
            WHERE id=%s
        """, (
            data["id"].strip(),
            data["name"].strip(),
            data["category"].strip(),
            data["unit"].strip(),
            data["price"],
            data["status"],
            data.get("description", "").strip(),
            product_id
        ))

        if cursor.rowcount == 0:
            cursor.execute(
                "SELECT id FROM products WHERE id=%s",
                (data["id"].strip(),)
            )

            if not cursor.fetchone():
                connection.rollback()
                return jsonify({"error": "Product not found"}), 404

        connection.commit()

        return jsonify({
            "message": "Product updated successfully"
        }), 200

    except Error as error:
        connection.rollback()

        if error.errno == 1062:
            return jsonify({"error": "Product ID already exists"}), 409

        return jsonify({"error": "Could not update product"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# DELETE PRODUCT
@products_bp.route("/<string:product_id>", methods=["DELETE"])
def delete_product(product_id):
    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute(
            "DELETE FROM products WHERE id=%s",
            (product_id,)
        )

        if cursor.rowcount == 0:
            connection.rollback()
            return jsonify({"error": "Product not found"}), 404

        connection.commit()

        return jsonify({
            "message": "Product deleted successfully"
        }), 200

    except Error:
        connection.rollback()
        return jsonify({"error": "Could not delete product"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


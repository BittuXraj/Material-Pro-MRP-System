
from flask import Blueprint, request, jsonify
from database.connection import get_db_connection
from decimal import Decimal, InvalidOperation
from datetime import date
import re

production_bp = Blueprint("production", __name__)


def check_materials(cursor, product_id, production_quantity):
    cursor.execute(
        "SELECT id FROM boms WHERE product_id = %s",
        (product_id,)
    )
    bom = cursor.fetchone()

    if not bom:
        return {
            "has_bom": False,
            "message": "No BOM found for this product.",
            "components": [],
            "total_shortages": 0
        }

    cursor.execute("""
        SELECT
            bc.material_id,
            m.name AS material_name,
            m.unit,
            bc.quantity AS quantity_per_product,
            (bc.quantity * %s) AS required_quantity,
            m.quantity AS available_quantity
        FROM bom_components bc
        JOIN materials m ON m.id = bc.material_id
        WHERE bc.bom_id = %s
    """, (production_quantity, bom["id"]))

    rows = cursor.fetchall()
    components = []
    total_shortages = 0

    for row in rows:
        required = Decimal(str(row["required_quantity"]))
        available = Decimal(str(row["available_quantity"]))
        shortage = max(required - available, Decimal("0"))

        if shortage > 0:
            total_shortages += 1

        components.append({
            "material_id": row["material_id"],
            "material_name": row["material_name"],
            "unit": row["unit"],
            "required_quantity": float(required),
            "available_quantity": float(available),
            "shortage": float(shortage),
            "status": "Shortage" if shortage > 0 else "Available"
        })

    return {
        "has_bom": True,
        "components": components,
        "total_components": len(components),
        "total_shortages": total_shortages,
        "can_produce": total_shortages == 0
    }


def generate_order_id(cursor):
    cursor.execute("SELECT id FROM production_orders")
    ids = cursor.fetchall()

    numbers = []
    for row in ids:
        match = re.fullmatch(r"PO-(\d+)", row["id"])
        if match:
            numbers.append(int(match.group(1)))

    next_number = max(numbers, default=0) + 1
    return f"PO-{next_number:03d}"


def validate_order(data):
    required_fields = [
        "product_id", "quantity",
        "start_date", "due_date", "status"
    ]

    for field in required_fields:
        if data.get(field) in (None, ""):
            return f"{field} is required."

    try:
        quantity = Decimal(str(data["quantity"]))
        if not quantity.is_finite() or quantity <= 0:
            return "Quantity must be greater than zero."
        start_date = date.fromisoformat(data["start_date"])
        due_date = date.fromisoformat(data["due_date"])
    except (InvalidOperation, ValueError, TypeError):
        return "Invalid quantity or date format."

    if due_date < start_date:
        return "Due date cannot be before start date."

    if data["status"] not in ["Planned", "In Progress", "Completed"]:
        return "Invalid order status."

    return None


@production_bp.route("/", methods=["GET"])
def get_orders():
    connection = get_db_connection()
    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("""
            SELECT
                po.id,
                po.product_id,
                p.name AS product_name,
                po.quantity,
                po.start_date,
                po.due_date,
                po.status,
                po.created_at,
                po.updated_at
            FROM production_orders po
            JOIN products p ON p.id = po.product_id
            ORDER BY po.created_at DESC
        """)

        orders = cursor.fetchall()

        for order in orders:
            order["start_date"] = order["start_date"].isoformat()
            order["due_date"] = order["due_date"].isoformat()
            order["created_at"] = order["created_at"].isoformat() if order["created_at"] else None
            order["updated_at"] = order["updated_at"].isoformat() if order["updated_at"] else None

            check = check_materials(
                cursor,
                order["product_id"],
                Decimal(str(order["quantity"]))
            )

            order["material_check"] = (
                "No BOM" if not check["has_bom"]
                else "Available" if check["can_produce"]
                else "Shortage"
            )

        cursor.close()
        return jsonify(orders), 200

    except Exception as error:
        return jsonify({"message": str(error)}), 500
    finally:
        connection.close()


@production_bp.route("/check-materials/<product_id>", methods=["GET"])
def material_check(product_id):
    try:
        quantity = Decimal(request.args.get("quantity", "0"))
        if not quantity.is_finite() or quantity <= 0:
            return jsonify({"message": "Quantity must be greater than zero."}), 400
    except (InvalidOperation, ValueError):
        return jsonify({"message": "Invalid quantity."}), 400

    connection = get_db_connection()
    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id, name FROM products WHERE id = %s", (product_id,))
        product = cursor.fetchone()

        if not product:
            return jsonify({"message": "Product not found."}), 404

        result = check_materials(cursor, product_id, quantity)
        result["product_id"] = product_id
        result["product_name"] = product["name"]
        result["production_quantity"] = float(quantity)

        cursor.close()
        return jsonify(result), 200

    except Exception as error:
        return jsonify({"message": str(error)}), 500
    finally:
        connection.close()


@production_bp.route("/", methods=["POST"])
def create_order():
    data = request.get_json(silent=True) or {}
    error = validate_order(data)

    if error:
        return jsonify({"message": error}), 400

    connection = get_db_connection()
    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id FROM products WHERE id = %s", (data["product_id"],))
        if not cursor.fetchone():
            return jsonify({"message": "Product not found."}), 404

        check = check_materials(
            cursor,
            data["product_id"],
            Decimal(str(data["quantity"]))
        )

        if not check["has_bom"]:
            return jsonify({
                "message": "Cannot create production order: this product has no BOM."
            }), 400

        if not check["can_produce"]:
            return jsonify({
                "message": "Insufficient material stock. Resolve shortages before creating this order.",
                "material_check": check
            }), 409

        order_id = generate_order_id(cursor)

        cursor.execute("""
            INSERT INTO production_orders
            (id, product_id, quantity, start_date, due_date, status)
            VALUES (%s, %s, %s, %s, %s, %s)
        """, (
            order_id,
            data["product_id"],
            data["quantity"],
            data["start_date"],
            data["due_date"],
            data["status"]
        ))

        connection.commit()
        cursor.close()

        return jsonify({
            "message": "Production order created successfully.",
            "id": order_id
        }), 201

    except Exception as error:
        connection.rollback()
        return jsonify({"message": str(error)}), 500
    finally:
        connection.close()


@production_bp.route("/<order_id>", methods=["PUT"])
def update_order(order_id):
    data = request.get_json(silent=True) or {}
    error = validate_order(data)

    if error:
        return jsonify({"message": error}), 400

    connection = get_db_connection()
    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            "SELECT id FROM production_orders WHERE id = %s",
            (order_id,)
        )
        if not cursor.fetchone():
            return jsonify({"message": "Production order not found."}), 404

        cursor.execute("SELECT id FROM products WHERE id = %s", (data["product_id"],))
        if not cursor.fetchone():
            return jsonify({"message": "Product not found."}), 404

        check = check_materials(
            cursor,
            data["product_id"],
            Decimal(str(data["quantity"]))
        )

        if not check["has_bom"] or not check["can_produce"]:
            return jsonify({
                "message": "A valid BOM and sufficient stock are required.",
                "material_check": check
            }), 409

        cursor.execute("""
            UPDATE production_orders
            SET product_id = %s,
                quantity = %s,
                start_date = %s,
                due_date = %s,
                status = %s
            WHERE id = %s
        """, (
            data["product_id"],
            data["quantity"],
            data["start_date"],
            data["due_date"],
            data["status"],
            order_id
        ))

        connection.commit()
        cursor.close()

        return jsonify({"message": "Production order updated successfully."}), 200

    except Exception as error:
        connection.rollback()
        return jsonify({"message": str(error)}), 500
    finally:
        connection.close()


@production_bp.route("/<order_id>", methods=["DELETE"])
def delete_order(order_id):
    connection = get_db_connection()
    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor()
        cursor.execute(
            "DELETE FROM production_orders WHERE id = %s",
            (order_id,)
        )

        if cursor.rowcount == 0:
            return jsonify({"message": "Production order not found."}), 404

        connection.commit()
        cursor.close()

        return jsonify({"message": "Production order deleted successfully."}), 200

    except Exception as error:
        connection.rollback()
        return jsonify({"message": str(error)}), 500
    finally:
        connection.close()

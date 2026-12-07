from decimal import Decimal, InvalidOperation
from flask import Blueprint, request, jsonify
from database.connection import get_db_connection
from mysql.connector import Error
from datetime import date

purchase_orders_bp = Blueprint("purchase_orders", __name__)

VALID_STATUSES = ("Draft", "Ordered", "Cancelled")


def generate_po_id(cursor):
    cursor.execute("""
        SELECT MAX(CAST(SUBSTRING(id, 4) AS UNSIGNED))
        FROM purchase_orders
        WHERE id REGEXP '^PO-[0-9]+$'
    """)
    result = cursor.fetchone()
    next_number = (result[0] or 0) + 1
    return f"PO-{next_number:03d}"


def validate_order(data):
    required = [
        "supplier_id", "material_id", "quantity",
        "unit_price", "order_date", "delivery_date"
    ]

    for field in required:
        if data.get(field) in (None, ""):
            return f"{field} is required"

    try:
        quantity = float(data["quantity"])
        unit_price = float(data["unit_price"])
        order_date = date.fromisoformat(data["order_date"])
        delivery_date = date.fromisoformat(data["delivery_date"])
    except (ValueError, TypeError):
        return "Invalid quantity, price or date"

    if quantity <= 0:
        return "Quantity must be greater than zero"

    if unit_price < 0:
        return "Unit price cannot be negative"

    if delivery_date < order_date:
        return "Delivery date cannot be earlier than order date"

    status = data.get("status", "Draft")
    if status not in VALID_STATUSES:
        return "Use Receive Goods to update receiving status"

    return None


@purchase_orders_bp.route("/", methods=["GET"])
def get_purchase_orders():
    connection = get_db_connection()
    if connection is None:
        return jsonify({"status": "error", "message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("""
            SELECT
                po.id,
                po.supplier_id AS supplierId,
                s.name AS supplierName,
                po.material_id AS materialId,
                m.name AS materialName,
                po.quantity,
                po.received_quantity AS receivedQuantity,
                po.unit_price AS unitPrice,
                po.total_amount AS totalAmount,
                po.order_date AS orderDate,
                po.delivery_date AS deliveryDate,
                po.status,
                po.reference,
                po.notes,
                po.created_at AS createdAt
            FROM purchase_orders po
            JOIN suppliers s ON po.supplier_id = s.id
            JOIN materials m ON po.material_id = m.id
            ORDER BY po.created_at DESC
        """)
        orders = cursor.fetchall()

        for order in orders:
            order["orderDate"] = order["orderDate"].isoformat()
            order["deliveryDate"] = order["deliveryDate"].isoformat()
            order["createdAt"] = order["createdAt"].isoformat() if order["createdAt"] else None

        return jsonify({"status": "success", "purchase_orders": orders})

    except Error as error:
        return jsonify({"status": "error", "message": str(error)}), 500
    finally:
        connection.close()


@purchase_orders_bp.route("/options", methods=["GET"])
def get_purchase_order_options():
    connection = get_db_connection()
    if connection is None:
        return jsonify({"status": "error", "message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT id, name, status
            FROM suppliers
            ORDER BY name
        """)
        suppliers = cursor.fetchall()

        cursor.execute("""
            SELECT id, name, category, unit, quantity
            FROM materials
            ORDER BY name
        """)
        materials = cursor.fetchall()

        return jsonify({
            "status": "success",
            "suppliers": suppliers,
            "materials": materials
        })

    except Error as error:
        return jsonify({"status": "error", "message": str(error)}), 500
    finally:
        connection.close()


@purchase_orders_bp.route("/", methods=["POST"])
def create_purchase_order():
    data = request.get_json(silent=True) or {}
    error_message = validate_order(data)

    if error_message:
        return jsonify({"status": "error", "message": error_message}), 400

    connection = get_db_connection()
    if connection is None:
        return jsonify({"status": "error", "message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor()

        cursor.execute(
            "SELECT status FROM suppliers WHERE id = %s",
            (data["supplier_id"],)
        )
        supplier = cursor.fetchone()

        if not supplier:
            return jsonify({"status": "error", "message": "Supplier not found"}), 404

        if supplier[0] != "Active":
            return jsonify({"status": "error", "message": "Inactive supplier cannot receive a new order"}), 400

        cursor.execute(
            "SELECT id FROM materials WHERE id = %s",
            (data["material_id"],)
        )
        if not cursor.fetchone():
            return jsonify({"status": "error", "message": "Material not found"}), 404

        order_id = generate_po_id(cursor)

        cursor.execute("""
            INSERT INTO purchase_orders (
                id, supplier_id, material_id, quantity,
                unit_price, order_date, delivery_date,
                status, reference, notes
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            order_id,
            data["supplier_id"],
            data["material_id"],
            data["quantity"],
            data["unit_price"],
            data["order_date"],
            data["delivery_date"],
            data.get("status", "Draft"),
            data.get("reference", ""),
            data.get("notes", "")
        ))

        connection.commit()

        return jsonify({
            "status": "success",
            "message": "Purchase order created successfully",
            "id": order_id
        }), 201

    except Error as error:
        connection.rollback()
        return jsonify({"status": "error", "message": str(error)}), 500
    finally:
        connection.close()


@purchase_orders_bp.route("/<order_id>", methods=["PUT"])
def update_purchase_order(order_id):
    data = request.get_json(silent=True) or {}
    error_message = validate_order(data)

    if error_message:
        return jsonify({"status": "error", "message": error_message}), 400

    connection = get_db_connection()
    if connection is None:
        return jsonify({"status": "error", "message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor()

        cursor.execute("""
            SELECT received_quantity, status
            FROM purchase_orders
            WHERE id = %s
            FOR UPDATE
        """, (order_id,))
        existing = cursor.fetchone()

        if not existing:
            return jsonify({"status": "error", "message": "Purchase order not found"}), 404

        if existing[0] > 0 or existing[1] in ("Received", "Partially Received"):
            return jsonify({
                "status": "error",
                "message": "An order with received goods cannot be edited"
            }), 400

        cursor.execute(
            "SELECT status FROM suppliers WHERE id = %s",
            (data["supplier_id"],)
        )
        supplier = cursor.fetchone()

        if not supplier:
            return jsonify({"status": "error", "message": "Supplier not found"}), 404

        if supplier[0] != "Active":
            return jsonify({"status": "error", "message": "Select an active supplier"}), 400

        cursor.execute(
            "SELECT id FROM materials WHERE id = %s",
            (data["material_id"],)
        )
        if not cursor.fetchone():
            return jsonify({"status": "error", "message": "Material not found"}), 404

        cursor.execute("""
            UPDATE purchase_orders
            SET supplier_id = %s,
                material_id = %s,
                quantity = %s,
                unit_price = %s,
                order_date = %s,
                delivery_date = %s,
                status = %s,
                reference = %s,
                notes = %s
            WHERE id = %s
        """, (
            data["supplier_id"],
            data["material_id"],
            data["quantity"],
            data["unit_price"],
            data["order_date"],
            data["delivery_date"],
            data.get("status", "Draft"),
            data.get("reference", ""),
            data.get("notes", ""),
            order_id
        ))

        connection.commit()

        return jsonify({
            "status": "success",
            "message": "Purchase order updated successfully"
        })

    except Error as error:
        connection.rollback()
        return jsonify({"status": "error", "message": str(error)}), 500
    finally:
        connection.close()


@purchase_orders_bp.route("/<order_id>", methods=["DELETE"])
def delete_purchase_order(order_id):
    connection = get_db_connection()
    if connection is None:
        return jsonify({"status": "error", "message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor()

        cursor.execute("""
            SELECT received_quantity, status
            FROM purchase_orders
            WHERE id = %s
            FOR UPDATE
        """, (order_id,))
        order = cursor.fetchone()

        if not order:
            return jsonify({"status": "error", "message": "Purchase order not found"}), 404

        if order[0] > 0 or order[1] in ("Received", "Partially Received"):
            return jsonify({
                "status": "error",
                "message": "Orders with received goods cannot be deleted"
            }), 400

        cursor.execute(
            "DELETE FROM purchase_orders WHERE id = %s",
            (order_id,)
        )
        connection.commit()

        return jsonify({
            "status": "success",
            "message": "Purchase order deleted successfully"
        })

    except Error as error:
        connection.rollback()
        return jsonify({"status": "error", "message": str(error)}), 500
    finally:
        connection.close()



@purchase_orders_bp.route("/<order_id>/receive", methods=["POST"])
def receive_purchase_order(order_id):
    data = request.get_json(silent=True) or {}

    try:
        received_now = Decimal(str(data.get("quantity", "0")))
    except (InvalidOperation, ValueError, TypeError):
        return jsonify({
            "status": "error",
            "message": "Invalid received quantity"
        }), 400

    if not received_now.is_finite() or received_now <= 0:
        return jsonify({
            "status": "error",
            "message": "Received quantity must be greater than zero"
        }), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({
            "status": "error",
            "message": "Database connection failed"
        }), 500

    try:
        cursor = connection.cursor()

        cursor.execute("""
            SELECT material_id, quantity, received_quantity, status
            FROM purchase_orders
            WHERE id = %s
            FOR UPDATE
        """, (order_id,))

        order = cursor.fetchone()

        if not order:
            return jsonify({
                "status": "error",
                "message": "Purchase order not found"
            }), 404

        material_id, ordered_qty, already_received, current_status = order

        if current_status in ("Draft", "Cancelled", "Received"):
            return jsonify({
                "status": "error",
                "message": "This order cannot receive goods in its current status"
            }), 400

        remaining = ordered_qty - already_received

        if received_now > remaining:
            return jsonify({
                "status": "error",
                "message": f"Only {remaining} units are remaining to be received"
            }), 400

        new_received_total = already_received + received_now

        new_status = (
            "Received"
            if new_received_total == ordered_qty
            else "Partially Received"
        )

        cursor.execute("""
            UPDATE purchase_orders
            SET received_quantity = %s,
                status = %s
            WHERE id = %s
        """, (new_received_total, new_status, order_id))

        cursor.execute("""
            UPDATE materials
            SET quantity = quantity + %s
            WHERE id = %s
        """, (received_now, material_id))

        cursor.execute("""
            INSERT INTO inventory_movements (
                material_id, movement_type, quantity, note
            )
            VALUES (%s, 'IN', %s, %s)
        """, (
            material_id,
            received_now,
            f"Purchase order {order_id} goods received"
        ))

        connection.commit()

        return jsonify({
            "status": "success",
            "message": "Goods received and inventory updated",
            "received_now": float(received_now),
            "total_received": float(new_received_total),
            "remaining_quantity": float(ordered_qty - new_received_total),
            "order_status": new_status
        })

    except Error as error:
        connection.rollback()
        return jsonify({
            "status": "error",
            "message": str(error)
        }), 500

    except Exception as error:
        connection.rollback()
        print("Receive goods error:", repr(error))
        return jsonify({
            "status": "error",
            "message": "Unable to receive goods. Check Flask terminal."
        }), 500

    finally:
        connection.close()

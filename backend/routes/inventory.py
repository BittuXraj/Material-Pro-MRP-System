
from flask import Blueprint, request, jsonify
from database.connection import get_db_connection
from mysql.connector import Error
from decimal import Decimal, InvalidOperation

inventory_bp = Blueprint("inventory", __name__)


# GET INVENTORY MOVEMENT HISTORY
@inventory_bp.route("/movements", methods=["GET"])
def get_movements():
    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT id, material_id, movement_type,
                   quantity, note, created_at
            FROM inventory_movements
            ORDER BY created_at DESC, id DESC
        """)

        movements = cursor.fetchall()

        for item in movements:
            item["quantity"] = float(item["quantity"])
            item["created_at"] = item["created_at"].isoformat()

        return jsonify(movements), 200

    except Error:
        return jsonify({"error": "Could not fetch movements"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# ADD STOCK IN / STOCK OUT MOVEMENT
@inventory_bp.route("/movements", methods=["POST"])
def add_movement():
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Invalid request data"}), 400

    material_id = data.get("material_id")
    movement_type = data.get("movement_type")
    note = data.get("note", "")

    if not isinstance(material_id, str) or not material_id.strip():
        return jsonify({"error": "Material ID is required"}), 400

    if movement_type not in ["IN", "OUT"]:
        return jsonify({"error": "Movement type must be IN or OUT"}), 400

    if not isinstance(note, str):
        return jsonify({"error": "Note must be text"}), 400

    try:
        quantity = Decimal(str(data.get("quantity")))
        if not quantity.is_finite() or quantity <= 0:
            raise InvalidOperation
    except (InvalidOperation, ValueError, TypeError):
        return jsonify({"error": "Quantity must be a positive number"}), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        # Lock material row to prevent conflicting stock updates
        cursor.execute(
            "SELECT quantity FROM materials WHERE id = %s FOR UPDATE",
            (material_id.strip(),)
        )

        material = cursor.fetchone()

        if material is None:
            connection.rollback()
            return jsonify({"error": "Material not found"}), 404

        current_stock = Decimal(str(material["quantity"]))

        if movement_type == "OUT" and quantity > current_stock:
            connection.rollback()
            return jsonify({"error": "Insufficient stock"}), 400

        if movement_type == "IN":
            new_stock = current_stock + quantity
        else:
            new_stock = current_stock - quantity

        cursor.execute("""
            UPDATE materials
            SET quantity = %s
            WHERE id = %s
        """, (new_stock, material_id.strip()))

        cursor.execute("""
            INSERT INTO inventory_movements
            (material_id, movement_type, quantity, note)
            VALUES (%s, %s, %s, %s)
        """, (
            material_id.strip(),
            movement_type,
            quantity,
            note.strip() or None
        ))

        movement_id = cursor.lastrowid
        connection.commit()

        return jsonify({
            "message": "Inventory movement recorded successfully",
            "movement_id": movement_id,
            "material_id": material_id,
            "movement_type": movement_type,
            "quantity": float(quantity),
            "current_stock": float(new_stock)
        }), 201

    except Error:
        connection.rollback()
        return jsonify({"error": "Could not record inventory movement"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()

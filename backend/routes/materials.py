
from flask import Blueprint, request, jsonify
from database.connection import get_db_connection
from mysql.connector import Error

materials_bp = Blueprint("materials", __name__)


def validate_material(data):
    required = ["id", "name", "category", "unit", "quantity", "minimum"]

    if not isinstance(data, dict):
        return "Invalid request data"

    for field in required:
        if field not in data or data[field] is None:
            return f"{field} is required"

    for field in ["id", "name", "category", "unit"]:
        if not isinstance(data[field], str) or not data[field].strip():
            return f"{field} must be a non-empty string"

    try:
        quantity = float(data["quantity"])
        minimum = float(data["minimum"])
    except (ValueError, TypeError):
        return "Quantity and minimum must be numbers"

    if quantity < 0 or minimum < 0:
        return "Quantity and minimum cannot be negative"

    return None



# GET ALL MATERIALS
@materials_bp.route("/", methods=["GET"])
def get_materials():
    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT id, name, category, unit, quantity, minimum
            FROM materials
            ORDER BY id
        """)

        materials = cursor.fetchall()

        for item in materials:
            item["quantity"] = float(item["quantity"])
            item["minimum"] = float(item["minimum"])

        return jsonify(materials), 200

    except Error:
        return jsonify({"error": "Could not fetch materials"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()

# ADD MATERIAL
@materials_bp.route("/", methods=["POST"])
def add_material():
    data = request.get_json(silent=True)
    error = validate_material(data)

    if error:
        return jsonify({"error": error}), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute("""
            INSERT INTO materials
            (id, name, category, unit, quantity, minimum)
            VALUES (%s, %s, %s, %s, %s, %s)
        """, (
            data["id"].strip(),
            data["name"].strip(),
            data["category"].strip(),
            data["unit"].strip(),
            data["quantity"],
            data["minimum"]
        ))

        connection.commit()

        return jsonify({
            "message": "Material added successfully",
            "id": data["id"]
        }), 201

    except Error as error:
        connection.rollback()

        if error.errno == 1062:
            return jsonify({"error": "Material ID already exists"}), 409

        return jsonify({"error": "Could not add material"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# UPDATE MATERIAL
@materials_bp.route("/<string:old_id>", methods=["PUT"])
def update_material(old_id):
    data = request.get_json(silent=True)
    error = validate_material(data)

    if error:
        return jsonify({"error": error}), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute("""
            UPDATE materials
            SET id=%s, name=%s, category=%s, unit=%s,
                quantity=%s, minimum=%s
            WHERE id=%s
        """, (
            data["id"].strip(),
            data["name"].strip(),
            data["category"].strip(),
            data["unit"].strip(),
            data["quantity"],
            data["minimum"],
            old_id
        ))

        if cursor.rowcount == 0:
            cursor.execute(
                "SELECT id FROM materials WHERE id=%s",
                (data["id"].strip(),)
            )

            if not cursor.fetchone():
                connection.rollback()
                return jsonify({"error": "Material not found"}), 404

        connection.commit()

        return jsonify({"message": "Material updated successfully"}), 200

    except Error as error:
        connection.rollback()

        if error.errno == 1062:
            return jsonify({"error": "Material ID already exists"}), 409

        return jsonify({"error": "Could not update material"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# DELETE MATERIAL
@materials_bp.route("/<string:material_id>", methods=["DELETE"])
def delete_material(material_id):
    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute(
            "DELETE FROM materials WHERE id=%s",
            (material_id,)
        )

        if cursor.rowcount == 0:
            return jsonify({"error": "Material not found"}), 404

        connection.commit()

        return jsonify({
            "message": "Material deleted successfully"
        }), 200

    except Error:
        connection.rollback()
        return jsonify({"error": "Could not delete material"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()

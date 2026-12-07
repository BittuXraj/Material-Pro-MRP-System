
from flask import Blueprint, request, jsonify
from database.connection import get_db_connection
from mysql.connector import IntegrityError

suppliers_bp = Blueprint("suppliers", __name__)


def supplier_dict(row):
    return {
        "id": row["id"],
        "name": row["name"],
        "contactPerson": row["contact_person"],
        "email": row["email"],
        "phone": row["phone"],
        "leadTime": row["lead_time"],
        "status": row["status"],
        "suppliedMaterials": row["supplied_materials"] or "",
        "address": row["address"] or "",
        "createdAt": row["created_at"].isoformat() if row["created_at"] else None
    }


def validate_supplier(data):
    required = ["name", "contactPerson", "email", "phone", "leadTime"]

    for field in required:
        if data.get(field) is None or str(data[field]).strip() == "":
            return f"{field} is required"

    try:
        lead_time = int(data["leadTime"])
        if lead_time < 0:
            return "Lead time cannot be negative"
    except (ValueError, TypeError):
        return "Lead time must be a valid integer"

    if data.get("status", "Active") not in ["Active", "Inactive"]:
        return "Invalid supplier status"

    return None


@suppliers_bp.route("/", methods=["GET"])
def get_suppliers():
    connection = get_db_connection()

    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute("SELECT * FROM suppliers ORDER BY created_at DESC")
        rows = cursor.fetchall()

        return jsonify([supplier_dict(row) for row in rows]), 200

    except Exception as error:
        return jsonify({"message": str(error)}), 500

    finally:
        connection.close()


@suppliers_bp.route("/", methods=["POST"])
def add_supplier():
    data = request.get_json(silent=True) or {}
    error = validate_supplier(data)

    if error:
        return jsonify({"message": error}), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor()

        cursor.execute("""
            INSERT INTO suppliers (
                id, name, contact_person, email, phone,
                lead_time, status, supplied_materials, address
            )
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            data["id"],
            data["name"].strip(),
            data["contactPerson"].strip(),
            data["email"].strip().lower(),
            data["phone"].strip(),
            int(data["leadTime"]),
            data.get("status", "Active"),
            data.get("suppliedMaterials", "").strip(),
            data.get("address", "").strip()
        ))

        connection.commit()

        return jsonify({
            "message": "Supplier added successfully",
            "id": data["id"]
        }), 201

    except IntegrityError:
        connection.rollback()
        return jsonify({
            "message": "Supplier ID or email already exists"
        }), 409

    except Exception as error:
        connection.rollback()
        return jsonify({"message": str(error)}), 500

    finally:
        connection.close()


@suppliers_bp.route("/<supplier_id>", methods=["PUT"])
def update_supplier(supplier_id):
    data = request.get_json(silent=True) or {}
    error = validate_supplier(data)

    if error:
        return jsonify({"message": error}), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor()

        cursor.execute("""
            UPDATE suppliers
            SET name = %s,
                contact_person = %s,
                email = %s,
                phone = %s,
                lead_time = %s,
                status = %s,
                supplied_materials = %s,
                address = %s
            WHERE id = %s
        """, (
            data["name"].strip(),
            data["contactPerson"].strip(),
            data["email"].strip().lower(),
            data["phone"].strip(),
            int(data["leadTime"]),
            data.get("status", "Active"),
            data.get("suppliedMaterials", "").strip(),
            data.get("address", "").strip(),
            supplier_id
        ))

        if cursor.rowcount == 0:
            cursor.execute(
                "SELECT id FROM suppliers WHERE id = %s",
                (supplier_id,)
            )
            if cursor.fetchone() is None:
                return jsonify({"message": "Supplier not found"}), 404

        connection.commit()

        return jsonify({"message": "Supplier updated successfully"}), 200

    except IntegrityError:
        connection.rollback()
        return jsonify({"message": "Email is already registered"}), 409

    except Exception as error:
        connection.rollback()
        return jsonify({"message": str(error)}), 500

    finally:
        connection.close()


@suppliers_bp.route("/<supplier_id>", methods=["DELETE"])
def delete_supplier(supplier_id):
    connection = get_db_connection()

    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor()
        cursor.execute(
            "DELETE FROM suppliers WHERE id = %s",
            (supplier_id,)
        )

        if cursor.rowcount == 0:
            return jsonify({"message": "Supplier not found"}), 404

        connection.commit()

        return jsonify({"message": "Supplier deleted successfully"}), 200

    except Exception as error:
        connection.rollback()
        return jsonify({"message": str(error)}), 500

    finally:
        connection.close()

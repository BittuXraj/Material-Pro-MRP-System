
from flask import Blueprint, request, jsonify
from database.connection import get_db_connection
from mysql.connector import Error
from decimal import Decimal, InvalidOperation
from datetime import datetime

bom_bp = Blueprint("bom", __name__)


def validate_bom(data):
    if not isinstance(data, dict):
        return "Invalid request data"

    product_id = data.get("product_id")
    components = data.get("components")

    if not isinstance(product_id, str) or not product_id.strip():
        return "Product ID is required"

    if not isinstance(components, list) or len(components) == 0:
        return "At least one component is required"

    used_materials = set()

    for component in components:
        if not isinstance(component, dict):
            return "Invalid component data"

        material_id = component.get("material_id")

        if not isinstance(material_id, str) or not material_id.strip():
            return "Material ID is required for every component"

        if material_id in used_materials:
            return "Duplicate materials are not allowed"

        used_materials.add(material_id)

        try:
            quantity = Decimal(str(component.get("quantity")))

            if not quantity.is_finite() or quantity <= 0:
                return "Component quantity must be positive"

        except (InvalidOperation, ValueError, TypeError):
            return "Component quantity must be a valid number"

    return None


# GET ALL BOMS
@bom_bp.route("/", methods=["GET"])
def get_boms():
    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute("""
            SELECT
                b.id,
                b.product_id,
                b.created_at,
                b.updated_at,
                p.name AS product_name
            FROM boms b
            JOIN products p ON b.product_id = p.id
            ORDER BY b.created_at DESC
        """)

        boms = cursor.fetchall()

        for bom in boms:
            cursor.execute("""
                SELECT
                    bc.material_id,
                    m.name AS material_name,
                    m.unit,
                    bc.quantity
                FROM bom_components bc
                JOIN materials m ON bc.material_id = m.id
                WHERE bc.bom_id = %s
                ORDER BY bc.id
            """, (bom["id"],))

            components = cursor.fetchall()

            for component in components:
                component["quantity"] = float(component["quantity"])

            bom["components"] = components
            bom["created_at"] = bom["created_at"].isoformat()

            if bom["updated_at"]:
                bom["updated_at"] = bom["updated_at"].isoformat()

        return jsonify(boms), 200

    except Error:
        return jsonify({"error": "Could not fetch BOM records"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# CREATE BOM
@bom_bp.route("/", methods=["POST"])
def create_bom():
    data = request.get_json(silent=True)
    error = validate_bom(data)

    if error:
        return jsonify({"error": error}), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor()

        # Check product
        cursor.execute(
            "SELECT id FROM products WHERE id = %s",
            (data["product_id"].strip(),)
        )

        if not cursor.fetchone():
            return jsonify({"error": "Product not found"}), 404

        # Check materials
        for component in data["components"]:
            cursor.execute(
                "SELECT id FROM materials WHERE id = %s",
                (component["material_id"].strip(),)
            )

            if not cursor.fetchone():
                return jsonify({
                    "error": f"Material not found: {component['material_id']}"
                }), 404

        # Generate BOM ID on server
        bom_id = "BOM-" + datetime.now().strftime("%Y%m%d%H%M%S%f")

        cursor.execute("""
            INSERT INTO boms (id, product_id)
            VALUES (%s, %s)
        """, (bom_id, data["product_id"].strip()))

        for component in data["components"]:
            cursor.execute("""
                INSERT INTO bom_components
                (bom_id, material_id, quantity)
                VALUES (%s, %s, %s)
            """, (
                bom_id,
                component["material_id"].strip(),
                component["quantity"]
            ))

        connection.commit()

        return jsonify({
            "message": "BOM created successfully",
            "id": bom_id
        }), 201

    except Error as error:
        connection.rollback()

        if error.errno == 1062:
            return jsonify({
                "error": "This product already has a BOM or duplicate component exists"
            }), 409

        return jsonify({"error": "Could not create BOM"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# UPDATE BOM
@bom_bp.route("/<string:bom_id>", methods=["PUT"])
def update_bom(bom_id):
    data = request.get_json(silent=True)
    error = validate_bom(data)

    if error:
        return jsonify({"error": error}), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute(
            "SELECT id FROM boms WHERE id = %s FOR UPDATE",
            (bom_id,)
        )

        if not cursor.fetchone():
            connection.rollback()
            return jsonify({"error": "BOM not found"}), 404

        cursor.execute(
            "SELECT id FROM products WHERE id = %s",
            (data["product_id"].strip(),)
        )

        if not cursor.fetchone():
            connection.rollback()
            return jsonify({"error": "Product not found"}), 404

        for component in data["components"]:
            cursor.execute(
                "SELECT id FROM materials WHERE id = %s",
                (component["material_id"].strip(),)
            )

            if not cursor.fetchone():
                connection.rollback()
                return jsonify({
                    "error": f"Material not found: {component['material_id']}"
                }), 404

        cursor.execute("""
            UPDATE boms
            SET product_id = %s
            WHERE id = %s
        """, (data["product_id"].strip(), bom_id))

        cursor.execute(
            "DELETE FROM bom_components WHERE bom_id = %s",
            (bom_id,)
        )

        for component in data["components"]:
            cursor.execute("""
                INSERT INTO bom_components
                (bom_id, material_id, quantity)
                VALUES (%s, %s, %s)
            """, (
                bom_id,
                component["material_id"].strip(),
                component["quantity"]
            ))

        connection.commit()

        return jsonify({
            "message": "BOM updated successfully"
        }), 200

    except Error as error:
        connection.rollback()

        if error.errno == 1062:
            return jsonify({
                "error": "This product already has a BOM or duplicate component exists"
            }), 409

        return jsonify({"error": "Could not update BOM"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# DELETE BOM
@bom_bp.route("/<string:bom_id>", methods=["DELETE"])
def delete_bom(bom_id):
    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor()

        cursor.execute(
            "DELETE FROM boms WHERE id = %s",
            (bom_id,)
        )

        if cursor.rowcount == 0:
            connection.rollback()
            return jsonify({"error": "BOM not found"}), 404

        connection.commit()

        return jsonify({
            "message": "BOM deleted successfully"
        }), 200

    except Error:
        connection.rollback()
        return jsonify({"error": "Could not delete BOM"}), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()


# CALCULATE MATERIAL REQUIREMENTS
@bom_bp.route("/requirements/<string:product_id>", methods=["GET"])
def calculate_requirements(product_id):
    try:
        quantity = Decimal(request.args.get("quantity", "1"))

        if not quantity.is_finite() or quantity <= 0:
            raise InvalidOperation

    except (InvalidOperation, ValueError, TypeError):
        return jsonify({
            "error": "Quantity must be a positive number"
        }), 400

    connection = get_db_connection()

    if connection is None:
        return jsonify({"error": "Database connection failed"}), 500

    cursor = None

    try:
        cursor = connection.cursor(dictionary=True)

        cursor.execute(
            "SELECT id, name FROM products WHERE id = %s",
            (product_id,)
        )

        product = cursor.fetchone()

        if not product:
            return jsonify({"error": "Product not found"}), 404

        cursor.execute(
            "SELECT id FROM boms WHERE product_id = %s",
            (product_id,)
        )

        bom = cursor.fetchone()

        if not bom:
            return jsonify({"error": "No BOM exists for this product"}), 404

        cursor.execute("""
            SELECT
                m.id AS material_id,
                m.name AS material_name,
                m.unit,
                m.quantity AS available_quantity,
                bc.quantity AS quantity_per_product
            FROM bom_components bc
            JOIN materials m ON bc.material_id = m.id
            WHERE bc.bom_id = %s
        """, (bom["id"],))

        components = cursor.fetchall()

        results = []
        total_shortages = 0

        for component in components:
            required = (
                Decimal(str(component["quantity_per_product"])) * quantity
            )

            available = Decimal(str(component["available_quantity"]))
            shortage = max(Decimal("0"), required - available)

            if shortage > 0:
                total_shortages += 1

            results.append({
                "material_id": component["material_id"],
                "material_name": component["material_name"],
                "unit": component["unit"],
                "required_quantity": float(required),
                "available_quantity": float(available),
                "shortage": float(shortage),
                "status": "Shortage" if shortage > 0 else "Available"
            })

        return jsonify({
            "product_id": product["id"],
            "product_name": product["name"],
            "production_quantity": float(quantity),
            "total_components": len(results),
            "total_shortages": total_shortages,
            "components": results
        }), 200

    except Error:
        return jsonify({
            "error": "Could not calculate material requirements"
        }), 500

    finally:
        if cursor:
            cursor.close()
        connection.close()

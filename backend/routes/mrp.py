
from flask import Blueprint, jsonify
from database.connection import get_db_connection
from decimal import Decimal

mrp_bp = Blueprint("mrp", __name__)


@mrp_bp.route("/calculate", methods=["GET"])
def calculate_mrp():
    connection = get_db_connection()

    if connection is None:
        return jsonify({"message": "Database connection failed"}), 500

    try:
        cursor = connection.cursor(dictionary=True)

        # Only Planned and In Progress orders are included.
        cursor.execute("""
            SELECT
                po.id,
                po.product_id,
                p.name AS product_name,
                po.quantity,
                po.start_date,
                po.due_date,
                po.status
            FROM production_orders po
            JOIN products p ON p.id = po.product_id
            WHERE po.status IN ('Planned', 'In Progress')
            ORDER BY po.created_at DESC
        """)

        orders = cursor.fetchall()

        requirements = {}
        included_orders = []
        missing_bom_orders = []

        for order in orders:
            production_quantity = Decimal(str(order["quantity"]))

            order_data = {
                "id": order["id"],
                "product_id": order["product_id"],
                "product_name": order["product_name"],
                "quantity": float(production_quantity),
                "start_date": order["start_date"].isoformat(),
                "due_date": order["due_date"].isoformat(),
                "status": order["status"]
            }

            cursor.execute(
                "SELECT id FROM boms WHERE product_id = %s",
                (order["product_id"],)
            )

            bom = cursor.fetchone()

            if not bom:
                order_data["bom_status"] = "No BOM"
                missing_bom_orders.append(order_data)
                included_orders.append(order_data)
                continue

            order_data["bom_status"] = "Available"
            included_orders.append(order_data)

            cursor.execute("""
                SELECT
                    m.id AS material_id,
                    m.name AS material_name,
                    m.unit,
                    m.quantity AS available_stock,
                    bc.quantity AS quantity_per_product
                FROM bom_components bc
                JOIN materials m ON m.id = bc.material_id
                WHERE bc.bom_id = %s
            """, (bom["id"],))

            components = cursor.fetchall()

            for component in components:
                material_id = component["material_id"]

                required = (
                    Decimal(str(component["quantity_per_product"]))
                    * production_quantity
                )

                if material_id not in requirements:
                    requirements[material_id] = {
                        "material_id": material_id,
                        "material_name": component["material_name"],
                        "unit": component["unit"],
                        "gross_requirement": Decimal("0"),
                        "available_stock": Decimal(
                            str(component["available_stock"])
                        ),
                        "order_ids": []
                    }

                item = requirements[material_id]
                item["gross_requirement"] += required
                item["order_ids"].append(order["id"])

        material_report = []

        for item in requirements.values():
            gross = item["gross_requirement"]
            available = item["available_stock"]
            net = max(gross - available, Decimal("0"))

            material_report.append({
                "material_id": item["material_id"],
                "material_name": item["material_name"],
                "gross_requirement": float(gross),
                "available_stock": float(available),
                "net_requirement": float(net),
                "unit": item["unit"],
                "status": "Shortage" if net > 0 else "Available",
                "order_ids": list(set(item["order_ids"]))
            })

        material_report.sort(
            key=lambda item: item["net_requirement"],
            reverse=True
        )

        shortage_items = [
            item for item in material_report
            if item["net_requirement"] > 0
        ]

        total_shortage = sum(
            (Decimal(str(item["net_requirement"])) for item in shortage_items),
            Decimal("0")
        )

        return jsonify({
            "status": "success",
            "production_orders": len(included_orders),
            "materials_required": len(material_report),
            "materials_with_shortage": len(shortage_items),
            "total_net_shortage": float(total_shortage),
            "materials": material_report,
            "included_orders": included_orders,
            "missing_bom_orders": missing_bom_orders
        }), 200

    except Exception as error:
        return jsonify({"message": str(error)}), 500

    finally:
        connection.close()

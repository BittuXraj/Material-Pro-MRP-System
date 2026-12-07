
from flask import Blueprint, jsonify
from database.connection import get_db_connection
from mysql.connector import Error

dashboard_bp = Blueprint("dashboard", __name__)


@dashboard_bp.route("/", methods=["GET"])
def get_dashboard_data():
    connection = get_db_connection()

    if connection is None:
        return jsonify({
            "status": "error",
            "message": "Database connection failed"
        }), 500

    try:
        cursor = connection.cursor(dictionary=True)

        # 1. Material statistics
        cursor.execute("""
            SELECT
                COUNT(*) AS total_materials,
                SUM(CASE
                    WHEN quantity <= minimum THEN 1
                    ELSE 0
                END) AS low_stock_count
            FROM materials
        """)
        material_stats = cursor.fetchone()

        # 2. Estimated inventory value using latest purchase price
        cursor.execute("""
            SELECT
                COALESCE(SUM(
                    m.quantity * COALESCE(
                        (
                            SELECT po.unit_price
                            FROM purchase_orders po
                            WHERE po.material_id = m.id
                              AND po.status != 'Cancelled'
                            ORDER BY po.order_date DESC, po.created_at DESC
                            LIMIT 1
                        ),
                        0
                    )
                ), 0) AS inventory_value
            FROM materials m
        """)
        inventory_stats = cursor.fetchone()

        # 3. Active production orders
        cursor.execute("""
            SELECT COUNT(*) AS active_orders
            FROM production_orders
            WHERE status IN ('Planned', 'In Progress')
        """)
        production_stats = cursor.fetchone()

        # 4. Recent production orders
        cursor.execute("""
            SELECT
                po.id,
                p.name AS product_name,
                po.quantity,
                po.start_date,
                po.status
            FROM production_orders po
            JOIN products p ON po.product_id = p.id
            ORDER BY po.created_at DESC
            LIMIT 5
        """)
        recent_orders = cursor.fetchall()

        for order in recent_orders:
            order["start_date"] = order["start_date"].isoformat()

        # 5. Low-stock materials
        cursor.execute("""
            SELECT
                id,
                name,
                quantity,
                minimum,
                unit,
                (minimum - quantity) AS shortage
            FROM materials
            WHERE quantity <= minimum
            ORDER BY (minimum - quantity) DESC
        """)
        low_stock_materials = cursor.fetchall()

        return jsonify({
            "status": "success",
            "total_materials": material_stats["total_materials"] or 0,
            "low_stock_count": material_stats["low_stock_count"] or 0,
            "inventory_value": float(inventory_stats["inventory_value"] or 0),
            "active_production_orders": production_stats["active_orders"] or 0,
            "recent_production_orders": recent_orders,
            "low_stock_materials": low_stock_materials
        })

    except Error as error:
        print("Dashboard database error:", error)
        return jsonify({
            "status": "error",
            "message": "Unable to load dashboard data"
        }), 500

    finally:
        connection.close()

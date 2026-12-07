
from flask import Flask, jsonify
from flask_cors import CORS
from database.connection import get_db_connection
from routes.materials import materials_bp
from routes.inventory import inventory_bp
from routes.products import products_bp
from routes.bom import bom_bp
from routes.production import production_bp
from routes.mrp import mrp_bp
from routes.suppliers import suppliers_bp
from routes.purchase_orders import purchase_orders_bp
from routes.dashboard import dashboard_bp
app = Flask(__name__)
app.register_blueprint(materials_bp, url_prefix="/api/materials")
app.register_blueprint(inventory_bp, url_prefix="/api/inventory")
app.register_blueprint(products_bp, url_prefix="/api/products")
app.register_blueprint(bom_bp, url_prefix="/api/bom")
app.register_blueprint(production_bp, url_prefix="/api/production")
app.register_blueprint(mrp_bp, url_prefix="/api/mrp")
app.register_blueprint(suppliers_bp, url_prefix="/api/suppliers")
app.register_blueprint(purchase_orders_bp, url_prefix="/api/purchase-orders")
app.register_blueprint(dashboard_bp, url_prefix="/api/dashboard")

CORS(app)


@app.route("/", methods=["GET"])
def home():
    return jsonify({
        "message": "Material Pro Backend is running!",
        "status": "success"
    })


@app.route("/api/health", methods=["GET"])
def health():
    connection = get_db_connection()

    if connection is None:
        return jsonify({
            "status": "error",
            "message": "Database connection failed"
        }), 500

    try:
        cursor = connection.cursor()
        cursor.execute("SELECT DATABASE()")
        database_name = cursor.fetchone()[0]
        cursor.close()

        return jsonify({
            "status": "success",
            "message": "Flask connected to MySQL successfully!",
            "database": database_name
        })

    finally:
        connection.close()


import os

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)

"""Menu Service: dishes by cuisine and event types.
Database: MongoDB (catering_menu). Cache: Redis (menu lists cached for 60 seconds)."""
import json
import os

import redis
from flask import Flask, jsonify, request, Response
from pymongo import MongoClient

app = Flask(__name__)
db = MongoClient(os.environ["MONGO_URL"]).get_default_database()
cache = redis.Redis(host=os.environ["REDIS_HOST"], port=6379,
                    password=os.environ.get("REDIS_PASSWORD"), decode_responses=True)

EVENTS = ["Wedding", "Birthday Party", "Anniversary", "Engagement", "Corporate Event", "Housewarming", "Other"]

# (name, cuisine, category, veg, price per plate in INR)
SEED = [
    ("Idli Vada Sambar", "South Indian", "Starter", True, 90),
    ("Masala Dosa", "South Indian", "Main", True, 120),
    ("Chicken Chettinad", "South Indian", "Main", False, 220),
    ("Hyderabadi Chicken Biryani", "South Indian", "Main", False, 250),
    ("Payasam", "South Indian", "Dessert", True, 70),
    ("Filter Coffee", "South Indian", "Beverage", True, 40),
    ("Paneer Tikka", "North Indian", "Starter", True, 180),
    ("Butter Chicken", "North Indian", "Main", False, 260),
    ("Dal Makhani", "North Indian", "Main", True, 160),
    ("Garlic Naan", "North Indian", "Main", True, 40),
    ("Gulab Jamun", "North Indian", "Dessert", True, 60),
    ("Sweet Lassi", "North Indian", "Beverage", True, 50),
    ("Veg Manchurian", "Chinese", "Starter", True, 140),
    ("Chilli Chicken", "Chinese", "Starter", False, 200),
    ("Hakka Noodles", "Chinese", "Main", True, 150),
    ("Schezwan Fried Rice", "Chinese", "Main", True, 160),
    ("Garlic Bread", "European", "Starter", True, 90),
    ("Margherita Pizza", "European", "Main", True, 220),
    ("Penne Alfredo Pasta", "European", "Main", True, 230),
    ("Herb Grilled Chicken", "European", "Main", False, 300),
    ("Tiramisu", "European", "Dessert", True, 150),
    ("Veg Tacos (Mexican)", "Other International", "Starter", True, 160),
    ("Falafel Wrap (Middle Eastern)", "Other International", "Starter", True, 140),
    ("Sushi Platter (Japanese)", "Other International", "Main", False, 350),
    ("Baklava (Turkish)", "Other International", "Dessert", True, 120),
]


def seed():
    if db.menu.count_documents({}) == 0:
        db.menu.insert_many([
            {"name": n, "cuisine": c, "category": k, "veg": v, "pricePerPlate": p}
            for n, c, k, v, p in SEED
        ])
        print("Seeded menu with", len(SEED), "dishes")


seed()


@app.get("/health")
def health():
    return jsonify(service="menu-service", status="UP")


@app.get("/menu")
def menu():
    cuisine = request.args.get("cuisine", "")
    key = "menu:" + cuisine
    cached = cache.get(key)
    if cached:
        return Response(cached, mimetype="application/json", headers={"X-Cache": "HIT"})
    query = {"cuisine": cuisine} if cuisine else {}
    items = [{**d, "_id": str(d["_id"])} for d in db.menu.find(query)]
    body = json.dumps(items)
    cache.setex(key, 60, body)
    return Response(body, mimetype="application/json", headers={"X-Cache": "MISS"})


@app.get("/menu/cuisines")
def cuisines():
    return jsonify(db.menu.distinct("cuisine"))


@app.get("/menu/events")
def events():
    return jsonify(EVENTS)

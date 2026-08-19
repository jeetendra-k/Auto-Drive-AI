import json
import os
import time
from fastapi import FastAPI, Header, HTTPException, Query
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
import psycopg2
import redis
from confluent_kafka import Producer

app = FastAPI(title="Auto-Drive AI Dealership Backend")

# Data Models
class VehicleServiceLog(BaseModel):
    vin: str
    customerName: str
    issueDescription: str

class LoginRequest(BaseModel):
    username: str
    password: str

# ----------------- PostgreSQL Setup & Fallback -----------------
db_connected = False
pg_conn = None

def get_db_connection():
    global db_connected, pg_conn
    try:
        conn = psycopg2.connect(
            host="127.0.0.1",
            port=5433,
            database="tekion_db",
            user="postgres",
            password="password"
        )
        conn.autocommit = True
        return conn
    except Exception as e:
        print(f"PostgreSQL connection failed: {e}")
        return None

# Try establishing initial connection and creating table
pg_conn = get_db_connection()
if pg_conn:
    try:
        cursor = pg_conn.cursor()
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS service_logs (
                id SERIAL PRIMARY KEY,
                tenant_id VARCHAR(100),
                vin VARCHAR(17),
                customer_name VARCHAR(255),
                issue_description TEXT,
                status VARCHAR(50)
            );
        """)
        db_connected = True
        cursor.close()
        print("PostgreSQL connection initialized.")
    except Exception as e:
        print(f"Failed to create table in PostgreSQL: {e}")
        db_connected = False
else:
    db_connected = False

# In-memory DB fallback
in_memory_db = []

# ----------------- Redis Setup & Fallback -----------------
redis_connected = False
r_client = None

try:
    r_client = redis.Redis(host='localhost', port=6379, db=0, decode_responses=True, socket_connect_timeout=2)
    r_client.ping()
    redis_connected = True
    print("Redis connection initialized.")
except Exception as e:
    print(f"Redis connection failed: {e}")
    redis_connected = False

# In-memory Redis cache fallback
in_memory_cache = {}

# ----------------- Kafka Setup & Fallback -----------------
kafka_connected = False
kafka_producer = None

try:
    kafka_producer = Producer({'bootstrap.servers': 'localhost:9092', 'socket.timeout.ms': 2000})
    kafka_connected = True
    print("Kafka producer initialized.")
except Exception as e:
    print(f"Kafka connection failed: {e}")
    kafka_connected = False

# ----------------- REST API Endpoints -----------------

@app.post("/api/v1/services")
def create_service_log(log: VehicleServiceLog, x_tenant_id: str = Header(..., alias="X-TenantID")):
    # 1. Save to Database
    saved_log = {
        "tenantId": x_tenant_id,
        "vin": log.vin,
        "customerName": log.customerName,
        "issueDescription": log.issueDescription,
        "status": "PENDING"
    }

    if db_connected:
        try:
            # Check connection, reconnect if dropped
            global pg_conn
            try:
                cursor = pg_conn.cursor()
                cursor.execute("SELECT 1")
                cursor.close()
            except:
                pg_conn = get_db_connection()
            
            if pg_conn:
                cursor = pg_conn.cursor()
                cursor.execute("""
                    INSERT INTO service_logs (tenant_id, vin, customer_name, issue_description, status)
                    VALUES (%s, %s, %s, %s, %s) RETURNING id;
                """, (x_tenant_id, log.vin, log.customerName, log.issueDescription, "PENDING"))
                row_id = cursor.fetchone()[0]
                saved_log["id"] = row_id
                cursor.close()
            else:
                raise Exception("Database reconnection failed")
        except Exception as e:
            print(f"DB insert failed: {e}. Storing in memory.")
            in_memory_db.append(saved_log)
    else:
        in_memory_db.append(saved_log)

    # 2. Publish to Kafka
    if kafka_connected:
        try:
            payload = json.dumps(saved_log)
            kafka_producer.produce(
                topic="service-logs",
                key=log.vin,
                value=payload.encode('utf-8')
            )
            kafka_producer.poll(0)
            kafka_producer.flush(1)
        except Exception as e:
            print(f"Kafka publish failed: {e}")

    return saved_log


@app.get("/api/v1/services/{vin}")
def get_history_by_vin(vin: str, nocache: bool = Query(False)):
    cache_key = f"vehicles:{vin}"

    # Simulate database query lag (e.g. 15ms)
    db_lag = 0.015

    # Check cache first if caching is enabled and not bypassed
    if not nocache:
        if redis_connected:
            try:
                cached_data = r_client.get(cache_key)
                if cached_data:
                    return json.loads(cached_data)
            except Exception as e:
                print(f"Redis get failed: {e}")
        else:
            if cache_key in in_memory_cache:
                return in_memory_cache[cache_key]

    # Cache miss or bypass -> query from database
    time.sleep(db_lag)  # Simulate DB latency
    results = []

    if db_connected:
        try:
            global pg_conn
            cursor = pg_conn.cursor()
            cursor.execute("""
                SELECT tenant_id, vin, customer_name, issue_description, status FROM service_logs
                WHERE vin = %s;
            """, (vin,))
            rows = cursor.fetchall()
            for r in rows:
                results.append({
                    "tenantId": r[0],
                    "vin": r[1],
                    "customerName": r[2],
                    "issueDescription": r[3],
                    "status": r[4]
                })
            cursor.close()
        except Exception as e:
            print(f"DB query failed: {e}")
            results = [log for log in in_memory_db if log["vin"] == vin]
    else:
        results = [log for log in in_memory_db if log["vin"] == vin]

    # Save to Cache
    if results:
        if redis_connected:
            try:
                r_client.set(cache_key, json.dumps(results), ex=3600)  # cache for 1 hour
            except Exception as e:
                print(f"Redis set failed: {e}")
        else:
            in_memory_cache[cache_key] = results

    return results


@app.get("/api/v1/services")
def get_all_services(tenant_id: str = Query(None)):
    results = []
    if db_connected:
        try:
            global pg_conn
            try:
                cursor = pg_conn.cursor()
                cursor.execute("SELECT 1")
                cursor.close()
            except:
                pg_conn = get_db_connection()
            
            if pg_conn:
                cursor = pg_conn.cursor()
                if tenant_id and tenant_id != "all":
                    cursor.execute("""
                        SELECT tenant_id, vin, customer_name, issue_description, status FROM service_logs
                        WHERE tenant_id = %s;
                    """, (tenant_id,))
                else:
                    cursor.execute("""
                        SELECT tenant_id, vin, customer_name, issue_description, status FROM service_logs;
                    """)
                rows = cursor.fetchall()
                for r in rows:
                    results.append({
                        "tenantId": r[0],
                        "vin": r[1],
                        "customerName": r[2],
                        "issueDescription": r[3],
                        "status": r[4]
                    })
                cursor.close()
            else:
                raise Exception("Database connection failed")
        except Exception as e:
            print(f"DB list fetch failed: {e}. Falling back to in-memory.")
            results = in_memory_db
    else:
        results = in_memory_db

    if tenant_id and tenant_id != "all":
        results = [log for log in results if log.get("tenantId") == tenant_id]

    return results


CREDENTIALS_DB = {
    "admin": {"password": "admin123", "role": "ADMIN", "tenantId": "all"},
    "rvce-motors-01": {"password": "rvce123", "role": "DEALER", "tenantId": "rvce-motors-01"},
    "dealership-101": {"password": "dealer101", "role": "DEALER", "tenantId": "dealership-101"},
    "dealership-202": {"password": "dealer202", "role": "DEALER", "tenantId": "dealership-202"}
}

@app.post("/api/v1/auth/login")
def login(credentials: LoginRequest):
    username = credentials.username.strip()
    password = credentials.password
    
    if username in CREDENTIALS_DB and CREDENTIALS_DB[username]["password"] == password:
        user_info = CREDENTIALS_DB[username]
        return {
            "status": "success",
            "role": user_info["role"],
            "tenantId": user_info["tenantId"]
        }
    
    raise HTTPException(status_code=401, detail="Invalid username or password")


@app.put("/api/v1/services/{vin}/status")
def update_service_status(vin: str, status_update: dict):
    new_status = status_update.get("status", "RELEASED")
    
    # 1. Update in Database
    updated = False
    if db_connected:
        try:
            global pg_conn
            try:
                cursor = pg_conn.cursor()
                cursor.execute("SELECT 1")
                cursor.close()
            except:
                pg_conn = get_db_connection()
            
            if pg_conn:
                cursor = pg_conn.cursor()
                cursor.execute("""
                    UPDATE service_logs 
                    SET status = %s 
                    WHERE vin = %s AND status != 'RELEASED';
                """, (new_status, vin))
                if cursor.rowcount > 0:
                    updated = True
                cursor.close()
            else:
                raise Exception("Database connection failed")
        except Exception as e:
            print(f"DB update failed: {e}. Updating in-memory fallback.")
    
    # Fallback/In-memory update
    for log in in_memory_db:
        if log.get("vin") == vin and log.get("status") != "RELEASED":
            log["status"] = new_status
            updated = True

    # 2. Clear Redis cache key for this VIN
    cache_key = f"vehicles:{vin}"
    if redis_connected:
        try:
            r_client.delete(cache_key)
            print(f"Redis cache cleared for key: {cache_key}")
        except Exception as e:
            print(f"Redis delete failed: {e}")
    else:
        if cache_key in in_memory_cache:
            del in_memory_cache[cache_key]

    if not updated:
        raise HTTPException(status_code=404, detail="No active service log found for this VIN")

    return {"message": f"Status updated to {new_status} for VIN {vin}"}


@app.get("/api/v1/insights")
def get_insights():
    # Read the AI processing logs from insights_db.json
    insights_path = "../ai-service/insights_db.json"
    if os.path.exists(insights_path):
        try:
            with open(insights_path, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception as e:
            print(f"Failed to read insights file: {e}")
            return []
    return []

# ----------------- Serve Frontend Static Files -----------------

# Serve the static UI files
frontend_dir = "../frontend"
if os.path.exists(frontend_dir):
    app.mount("/", StaticFiles(directory=frontend_dir, html=True), name="frontend")
else:
    @app.get("/")
    def read_root():
        return {"message": "Frontend static directory not found. Please place it in ../frontend"}

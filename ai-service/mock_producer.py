import json
import time
from confluent_kafka import Producer

# Kafka configuration
config = {
    'bootstrap.servers': 'localhost:9092'
}
producer = Producer(config)
topic = 'service-logs'

def delivery_report(err, msg):
    if err is not None:
        print(f"Message delivery failed: {err}")
    else:
        print(f"Message delivered to {msg.topic()} [{msg.partition()}] at offset {msg.offset()}")

# Sample vehicle service log events
events = [
    {
        "tenantId": "dealership-101",
        "vin": "12345XYZ67890ABC1",
        "customerName": "John Connor",
        "issueDescription": "Black smoke coming from the exhaust pipe under hard acceleration, and the check engine light is blinking."
    },
    {
        "tenantId": "dealership-202",
        "vin": "98765LMN43210DEF9",
        "customerName": "Marcus Wright",
        "issueDescription": "Metallic grinding noise when turning the steering wheel left or right at slow speeds."
    }
]

print("Starting Mock Producer...")
time.sleep(2)  # Give Kafka a second

for event in events:
    # Serialize to JSON (matching Spring Boot's JsonSerializer format)
    payload = json.dumps(event)
    print(f"Publishing event for VIN: {event['vin']}...")
    
    # Send message to Kafka
    producer.produce(
        topic=topic,
        key=event['vin'],
        value=payload.encode('utf-8'),
        callback=delivery_report
    )
    # Flush message
    producer.poll(0)

print("Flushing pending messages...")
producer.flush()
print("All mock events published successfully!")

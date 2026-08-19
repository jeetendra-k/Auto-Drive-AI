import json
import os
import sys
sys.stdout.reconfigure(encoding='utf-8')
from confluent_kafka import Consumer, KafkaError
from langchain_openai import ChatOpenAI
try:
    from langchain_community.embeddings import SentenceTransformerEmbeddings
    from langchain_community.vectorstores import Chroma
    has_chroma_support = True
except ImportError:
    has_chroma_support = False
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser

# Kafka Configuration
config = {
    'bootstrap.servers': 'localhost:9092',
    'group.id': 'ai-processor-group',
    'auto.offset.reset': 'earliest'
}
consumer = Consumer(config)
consumer.subscribe(['service-logs'])

# Get Groq API Key from environment variable
# Set it with: export GROQ_API_KEY=your_key_here (Linux/Mac)
#              $env:GROQ_API_KEY="your_key_here" (Windows PowerShell)
groq_api_key = os.environ.get("GROQ_API_KEY")
if not groq_api_key:
    raise ValueError("GROQ_API_KEY environment variable not set. See README for setup instructions.")

# Initialize LangChain ChatOpenAI connected to Groq API
# Groq API has an OpenAI-compatible endpoint at https://api.groq.com/openai/v1
llm = ChatOpenAI(
    model="qwen/qwen3.6-27b",
    openai_api_key=groq_api_key,
    openai_api_base="https://api.groq.com/openai/v1",
    temperature=0.2
)

# Initialize Vector Store or Local Fallback
if has_chroma_support:
    try:
        print("Initializing local SentenceTransformer embeddings model ('all-MiniLM-L6-v2')...")
        embeddings = SentenceTransformerEmbeddings(model_name="all-MiniLM-L6-v2")
        vector_store = Chroma(collection_name="automotive_logs", embedding_function=embeddings, persist_directory="./chroma_db")
        print("Using Chroma DB vector database.")
    except Exception as e:
        print(f"Error starting Chroma DB: {e}. Falling back to JSON database.")
        has_chroma_support = False

if not has_chroma_support:
    class JSONVectorStoreFallback:
        def __init__(self, filepath="./insights_db.json"):
            self.filepath = filepath
            self.data = []
            if os.path.exists(filepath):
                try:
                    with open(filepath, "r", encoding="utf-8") as f:
                        self.data = json.load(f)
                except:
                    pass
        def add_texts(self, texts, metadatas=None):
            for i, text in enumerate(texts):
                meta = metadatas[i] if metadatas else {}
                self.data.append({"text": text, "metadata": meta})
            with open(self.filepath, "w", encoding="utf-8") as f:
                json.dump(self.data, f, indent=2)
    vector_store = JSONVectorStoreFallback()
    print("Using insights_db.json file fallback for log insights.")

# Setup Generation Prompt
prompt = ChatPromptTemplate.from_template(
    "You are an elite Automotive AI Service Advisor at a high-end dealership.\n"
    "Analyze this raw incoming mechanic ticket:\n"
    "Customer: {customer}\n"
    "Reported Problem: {issue}\n\n"
    "Provide a highly structured 2-sentence summary:\n"
    "1. The probable root engineering cause.\n"
    "2. Recommended specific tools/parts standard for this repair."
)
chain = prompt | llm | StrOutputParser()

print("🚀 Groq AI Engine listening for incoming dealership events via Kafka streaming pipelines...")

try:
    while True:
        msg = consumer.poll(1.0)
        if msg is None:
            continue
        if msg.error():
            if msg.error().code() == KafkaError._PARTITION_EOF:
                continue
            elif msg.error().code() == 3 or msg.error().code() == KafkaError.UNKNOWN_TOPIC_OR_PART:
                print("Waiting for topic 'service-logs' to be created...")
                import time
                time.sleep(2)
                continue
            else:
                print(f"Kafka error occurred: {msg.error()}")
                break
        
        # Deserialize JSON payload from Spring Boot service
        try:
            data = json.loads(msg.value().decode('utf-8'))
        except Exception as parse_err:
            print(f"Failed to parse Kafka message JSON: {parse_err}")
            continue

        print(f"\n📥 Event Consumed! Ingesting Log for VIN: {data.get('vin')}")
        
        # Trigger Grok LLM analysis pipeline
        try:
            ai_summary = chain.invoke({
                "customer": data.get("customerName"),
                "issue": data.get("issueDescription")
            })
            print(f"🤖 Groq Diagnostic Summary:\n{ai_summary}")
            
            # Save into Chroma vector database for semantic search queries
            vector_store.add_texts(
                texts=[ai_summary],
                metadatas=[{"vin": data.get("vin"), "tenant": data.get("tenantId")}]
            )
            print("💾 Insights isolated and embedded into Vector Database.")
        except Exception as llm_err:
            print(f"❌ Error invoking Groq API or writing to Chroma: {llm_err}")

except KeyboardInterrupt:
    print("\nShutting down consumer...")
finally:
    consumer.close()

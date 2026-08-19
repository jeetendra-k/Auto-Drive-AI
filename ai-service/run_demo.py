import os
import sys
from langchain_openai import ChatOpenAI
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser

# Load Groq API key from environment variable
# Set it with: export GROQ_API_KEY=your_key_here (Linux/Mac)
#              $env:GROQ_API_KEY="your_key_here" (Windows PowerShell)
groq_api_key = os.environ.get("GROQ_API_KEY")
if not groq_api_key:
    raise ValueError("GROQ_API_KEY environment variable not set. Get a free key at https://console.groq.com")


print("[AI] Initializing ChatOpenAI with Groq base URL and qwen/qwen3.6-27b...")
llm = ChatOpenAI(
    model="qwen/qwen3.6-27b",
    openai_api_key=groq_api_key,
    openai_api_base="https://api.groq.com/openai/v1",
    temperature=0.2
)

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

# Mock data
mock_customer = "Sarah Connor"
mock_issue = "Squeaking sound from the front wheels when braking and the brake pedal feels very soft/spongy when pressed."

print("\n[Input] Simulating incoming Kafka event:")
print(f"   Customer: {mock_customer}")
print(f"   Issue Description: {mock_issue}")

print("\n[AI] Invoking Groq Llama-3.3-70b model...")

try:
    ai_summary = chain.invoke({
        "customer": mock_customer,
        "issue": mock_issue
    })
    print("\n[Output] Groq Diagnostic Summary Output:")
    print("====================================")
    print(ai_summary)
    print("====================================")
    print("\n[Status] End-to-end AI diagnosis demo completed successfully!")
except Exception as e:
    print(f"\n[Error] Error invoking Groq API: {e}")

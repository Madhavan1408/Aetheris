import os
import asyncio
from dotenv import load_dotenv
from groq import Groq

# Load environment configuration
load_dotenv()

async def test_groq():
    api_key = os.getenv("GROQ_API_KEY")
    model = os.getenv("GROQ_MODEL", "llama-3.1-8b-instant")
    print(f"--- Groq AI Connection Verifier ---")
    print(f"Model configured: {model}")
    
    if not api_key or api_key.startswith("gsk_mock"):
        print("[Status] GROQ_API_KEY is missing or a placeholder key is configured.")
        print("[Status] The application will fallback to simulated template summary responses automatically.")
        return

    print(f"Connecting to Groq with API Key prefix: '{api_key[:8]}...'")
    try:
        client = Groq(api_key=api_key)
        print("[1/2] Connection established. Sending test query...")
        
        # We run the synchronous call in a thread executor
        loop = asyncio.get_running_loop()
        response = await loop.run_in_executor(
            None,
            lambda: client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": "You are CareSync clinical assistant. Summarize clinical alert criteria in 30 words."},
                    {"role": "user", "content": "What parameters constitute the NEWS2 scoring algorithm?"}
                ],
                max_tokens=150,
                temperature=0.85
            )
        )
        print("[2/2] Response received from Groq:")
        print("-" * 50)
        content = response.choices[0].message.content
        print(content.encode('ascii', errors='replace').decode('ascii'))
        print("-" * 50)
        print("[Success] Groq AI Intelligence Layer is active and verified!")
    except Exception as e:
        print(f"[Failure] Error communicating with Groq API: {e}")
        print("[Status] Please check your GROQ_API_KEY, billing limits, and network connection.")

if __name__ == "__main__":
    asyncio.run(test_groq())

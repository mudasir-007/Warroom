.PHONY: up down build ps logs seed test lint fault-bad-deploy fault-db-lock fault-memory-leak fault-reset

up:
	docker compose up -d --build

down:
	docker compose down

build:
	docker compose build

ps:
	docker compose ps

logs:
	docker compose logs -f --tail=100

seed:
	python3 evals/seed_knowledge.py

test:
	pytest -v

lint:
	ruff check .

fault-bad-deploy:
	WARROOM_ENV=local python3 fault_injector/warroom_faults/cli.py --scenario bad_deploy --via-docker

fault-db-lock:
	WARROOM_ENV=local python3 fault_injector/warroom_faults/cli.py --scenario db_lock --via-docker

fault-memory-leak:
	WARROOM_ENV=local python3 fault_injector/warroom_faults/cli.py --scenario memory_leak --via-docker

fault-reset:
	WARROOM_ENV=local python3 fault_injector/warroom_faults/cli.py --scenario bad_deploy --reset --via-docker
	WARROOM_ENV=local python3 fault_injector/warroom_faults/cli.py --scenario db_lock --reset --via-docker

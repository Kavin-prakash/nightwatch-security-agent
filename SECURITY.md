# Security Policy

## Intentionally vulnerable software

This repository is a controlled training and hackathon demonstration target. The weaknesses listed in `src/LegacyOps.Api/vulnerabilities.json` are intentional and should not be reported as undisclosed vulnerabilities.

Do not deploy this application or expose port 5080 beyond the local loopback interface. Do not run it with production credentials, production files, cloud instance credentials, or access to sensitive internal services.

If you find a vulnerability outside the documented demonstration scope—for example, leaked real credentials in repository history—stop using the project and notify the repository owner privately.


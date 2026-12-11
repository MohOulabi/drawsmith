# Security

## Reporting a problem

Please do not report a security problem in a public issue or pull request.

Write instead to **[contact address to be filled in by the owner]**, or use GitHub's private vulnerability reporting on the repository's Security tab once it is turned on. Say which package and version you used, what you did, what happened, and what an attacker could gain. A small document, Mermaid text or command that shows the problem helps most.

The maintainers aim to answer within a week. Once the problem is understood, a fix is made and released, and you are credited in the release notes unless you ask not to be.

## Supported versions

Drawsmith has not had its first release yet. Once it has, fixes go into the latest release only.

## What counts

Drawsmith draws documents and text that may come from people or programs you do not trust. Anything that lets such input run code, reach the network or the file system, put markup or links into the SVG that the engine should have refused, or hang or exhaust a process far beyond its size is a security problem. So is a fault in how the command line loads a module named by `--pack` or `--font-set` that makes it load something other than the file named.

Running a module you named yourself with `--pack`, `--font-set` or `run` from code is not a problem: it runs with your rights, as any script does.

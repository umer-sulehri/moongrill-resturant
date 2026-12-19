const given = new URLSearchParams(location.search);
document.getElementById("address").value = given.get("address") ?? "";
const problem = document.getElementById("problem");
problem.textContent = given.get("problem") ?? "";
problem.hidden = !problem.textContent;

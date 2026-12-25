document.addEventListener("DOMContentLoaded", () => {

    const search =
        document.querySelector("[data-eco-search]");

    const select =
        document.querySelector("[data-eco-filter]");

    const cards =
        [...document.querySelectorAll("[data-eco-card]")];

    function applyFilter(){

        if(!cards.length)
            return;

        const query =
            (search?.value || "")
            .trim()
            .toLowerCase();

        const category =
            select?.value || "all";

        cards.forEach(card => {

            const text =
                card.innerText.toLowerCase();

            const cardCategory =
                card.dataset.category || "";

            const searchOK =
                !query ||
                text.includes(query);

            const categoryOK =
                category === "all" ||
                category === cardCategory;

            card.classList.toggle(
                "hidden",
                !(searchOK && categoryOK)
            );

        });

    }

    search?.addEventListener(
        "input",
        applyFilter
    );

    select?.addEventListener(
        "change",
        applyFilter
    );

});

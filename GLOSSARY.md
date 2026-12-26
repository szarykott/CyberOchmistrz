# CyberOchmistrz Domain Glossary

CyberOchmistrz helps a cruise steward (Polish: ochmistrz) plan meals and provisions for a sailing crew. This glossary defines the shared domain vocabulary.

## Cruises and crew

**Cruise** (Polish: rejs / rejsy)
A sailing trip with a crew, a sequence of days, a meal plan, and additional supplies.

**Cruise day** (Polish: dzień / dni)
A numbered day within a cruise to which recipes can be assigned.

**Crew** (Polish: załoga)
The collection of crew members participating in a cruise.

**Crew member** (Polish: załogant / załoganci)
A person in the cruise's crew with a diet and optional ingredient exclusions.

**Diet** (Polish: dieta)
A crew member's food preference: omnivore (wszystkożerna), vegetarian (wegetariańska), or vegan (wegańska). Ingredient exclusions are separate restrictions on what that person can eat.

## Recipes and meal planning

**Cookbook** (Polish: książka kucharska)
A named collection of recipes and the products they refer to. A cruise first uses a cookbook when a recipe or additional supply is added. Further additions require that same cookbook and the same content version until the entire cruise is explicitly updated.

**Recipe** (Polish: przepis / przepisy)
A preparation description with ingredient quantities per person, instructions, and suitable meal types.

**Recipe variant** (Polish: wariant przepisu)
A named set of additions, substitutions and omissions applied directly to a base recipe. Each portion uses either the base recipe or one variant, with the original preparation instructions as guidance.

**Recipe assignment** (Polish: przepis przypisany do dnia rejsu)
An occurrence of a recipe in a cruise's meal plan, with its own recipe snapshot, portion count, and meal slot. The planner sets separate portion counts for the base and each variant without assigning individuals.
_Avoid_: using "recipe" alone when the distinction between the catalog recipe and its assignment matters.

**Portion count** (Polish: liczba porcji)
The number of servings planned for one recipe assignment. It determines how much of that assignment's ingredients is needed and can differ from the crew size.

**Meal type** (Polish: rodzaj posiłku)
A category of meal: breakfast (śniadanie), dinner (obiad), supper (kolacja), or snack (przekąska). A recipe can be suitable for more than one meal type.

**Meal slot** (Polish: posiłek w danym dniu)
A place in a cruise day's meal plan identified by a meal type. Multiple recipe assignments can share one meal slot.

**Dish** (Polish: danie)
The food prepared from a recipe.

## Supplies and shopping

**Supply** (Polish: produkt / zapas)
A catalog product with a name, measurement dimension, culinary unit, and category that can be provisioned for a cruise. Supplies include ingredients and non-food products.

**Cruise product** (Polish: produkt rejsu)
A product whose details are retained by a cruise from its first use in a recipe assignment, additional supplies or a crew member’s exclusions. Importing another version leaves these details intact until an explicit whole-cruise update.

**Ingredient** (Polish: składnik / składniki)
A supply designated for use in recipes, with vegetarian and vegan suitability information. A recipe specifies a quantity of each ingredient per person.

**Measurement dimension** (Polish: wielkość)
The property used to quantify a product, such as mass, volume or count. The number of people and days can scale a requirement.

**Culinary unit** (Polish: jednostka kulinarna)
A unit used for preparation or use. Counts round up once per preparation after combining the base and all selected variants.

**Purchase unit** (Polish: jednostka zakupowa)
A unit used to buy a product. A cookbook author can estimate the relation between culinary and purchase units for that product, such as cloves per head of garlic.

**Additional supply** (Polish: dodatkowy zapas)
A supply included in a cruise independently of its recipe assignments. Its quantity can be fixed or scaled by crew size, cruise duration, or both.

**Shopping list** (Polish: lista zakupów)
The combined quantities of supplies needed for the cruise's recipe assignments and additional supplies, grouped by category.

## Terminology notes

The Polish route name "składniki" is used for a catalog containing ingredients and non-food supplies. Keep "supply" and "ingredient" distinct in domain discussions.

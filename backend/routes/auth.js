const express = require("express");
const bcrypt = require("bcrypt");
const User = require("../models/user");

const router = express.Router();

// REGISTER
router.post("/register", async (req, res) => {
    const { username, password } = req.body;

    try {
        const hashedPassword = await bcrypt.hash(password, 10);

        await User.create({
            username,
            password: hashedPassword
        });

        res.redirect("/login");
    } catch (err) {
        res.status(400).render("register", { error: "User already exists" });
    }
});

// LOGIN
router.post("/login", async (req, res) => {
    const { username, password } = req.body;

    const user = await User.findOne({ username });
    if (!user) return res.status(400).render("login", { error: "User not found" });

    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(400).render("login", { error: "Wrong password" });

    req.session.userId = user._id;
    res.redirect("/dashboard");
});

// LOGOUT
router.get("/logout", (req, res) => {
    req.session.destroy(() => {
        res.redirect("/login");
    });
});

module.exports = router;
